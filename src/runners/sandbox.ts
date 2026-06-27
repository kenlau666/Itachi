/**
 * SandboxRunner — wraps an inner runner and executes the clone inside an
 * isolation boundary chosen per clone (`spec.isolation`).
 *
 * Implemented now: `inherit` (passthrough) and `worktree` (git worktree —
 * filesystem REVERSIBILITY, not a security boundary; see docs/safety.md).
 * `container` and `vm` are reserved for Phases 4/5 and fail loudly.
 */

import { spawn } from "node:child_process";
import type { CloneRunner, RunContext } from "../core/runner-types.ts";
import type { CloneSpec, IsolationLevel } from "../core/clone.ts";
import { type CloneResult, failedResult } from "../core/result.ts";
import type { RunnerOptions } from "../core/runner.ts";
import { CliRunner } from "./cli.ts";
import { type ContainerConfig, type ContainerMount, containerWrapper } from "./container.ts";
import type { VmProvider } from "./vm.ts";

export type ExecFn = (
  cmd: string,
  args: string[],
  cwd?: string,
) => Promise<{ code: number | null; stdout: string; stderr: string }>;

const realExec: ExecFn = (cmd, args, cwd) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => (stdout += d.toString()));
    child.stderr?.on("data", (d) => (stderr += d.toString()));
    child.on("error", (e) => resolve({ code: null, stdout, stderr: stderr + String(e) }));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });

export interface SandboxRunnerOptions {
  inner: CloneRunner;
  /** Level used when a spec doesn't specify one. */
  defaultLevel?: IsolationLevel;
  /** Git repo root for worktree provisioning (defaults to process.cwd()). */
  repoRoot?: string;
  /** Where worktrees are created (defaults to <repoRoot>/.itachi-worktrees). */
  workdirBase?: string;
  /** Injectable for tests. */
  exec?: ExecFn;
  /** Base runner options (cliPath, permissionMode, spawnImpl) for container runs. */
  runnerOptions?: RunnerOptions;
  /** Container isolation config (Phase 4). */
  container?: ContainerConfig;
  /** VM / cloud sandbox provider (Phase 5). */
  vm?: VmProvider;
}

interface Box {
  cwd: string;
  dispose: () => Promise<void>;
}

export class SandboxRunner implements CloneRunner {
  private opts: SandboxRunnerOptions;
  private exec: ExecFn;
  constructor(opts: SandboxRunnerOptions) {
    this.opts = opts;
    this.exec = opts.exec ?? realExec;
  }

  async run(spec: CloneSpec, index: number, ctx: RunContext = {}): Promise<CloneResult> {
    const level = spec.isolation ?? this.opts.defaultLevel ?? "inherit";

    if (level === "inherit") {
      return this.opts.inner.run(spec, index, ctx);
    }
    if (level === "container") {
      return this.runInContainer(spec, index, ctx);
    }
    if (level === "vm") {
      return this.runInVm(spec, index, ctx);
    }

    // worktree
    let box: Box;
    try {
      box = await this.provisionWorktree(spec, index);
    } catch (err) {
      return failedResult(
        spec.key,
        spec.role,
        spec.model,
        "failed",
        `sandbox provisioning failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    try {
      // Scope the clone to the worktree: set BOTH the project root (cwd) and
      // the allowed dir to the worktree. addDirs alone does not move the root,
      // so without cwd the clone would edit the real repo in place.
      const scoped: CloneSpec = { ...spec, addDirs: [box.cwd] };
      return await this.opts.inner.run(scoped, index, { ...ctx, cwd: box.cwd });
    } finally {
      await box.dispose();
    }
  }

  /** Run the clone inside a container. The clone sees only the mounted work
   *  path, no host secrets, and the configured network. */
  private runInContainer(spec: CloneSpec, index: number, ctx: RunContext): Promise<CloneResult> {
    const cfg = this.opts.container ?? {};
    const runtime = cfg.runtime ?? "docker";
    const hostPath = cfg.workMount?.hostPath ?? spec.addDirs?.[0];
    const containerPath = cfg.workMount?.containerPath ?? "/work";
    const mount: ContainerMount | null = hostPath
      ? { hostPath, containerPath, readOnly: cfg.workMount?.readOnly }
      : null;

    // Deterministic name so the kill switch can `docker kill` the container —
    // SIGKILLing the docker client alone leaves the container running.
    const safeKey = spec.key.replace(/[^a-zA-Z0-9._-]/g, "_");
    const name = `itachi-${safeKey}-${index}`;

    const runner = new CliRunner({
      ...this.opts.runnerOptions,
      commandWrapper: containerWrapper(cfg, mount, name),
      onKill: () => {
        // Fire-and-forget teardown of the actual container.
        void this.exec(runtime, ["kill", name]);
      },
    });
    // Inside the container the clone is scoped to the container work path only.
    const scoped: CloneSpec = { ...spec, addDirs: mount ? [containerPath] : [] };
    return runner.run(scoped, index, ctx);
  }

  /** Run the clone in a remote VM/cloud sandbox via the configured provider. */
  private runInVm(spec: CloneSpec, index: number, ctx: RunContext): Promise<CloneResult> {
    const provider = this.opts.vm;
    if (!provider) {
      return Promise.resolve(
        failedResult(
          spec.key,
          spec.role,
          spec.model,
          "failed",
          `isolation "vm" requires a VmProvider (SandboxRunnerOptions.vm / runJob opts.vm); none configured`,
        ),
      );
    }
    const safeKey = spec.key.replace(/[^a-zA-Z0-9._-]/g, "_");
    const name = `itachi-${safeKey}-${index}`;

    const runner = new CliRunner({
      ...this.opts.runnerOptions,
      commandWrapper: (cli, claudeArgs) => provider.wrap(cli, claudeArgs, { name, spec }),
      onKill: () => {
        void provider.teardown?.(name);
      },
    });
    // The provider/image owns the remote workspace; don't pass host paths.
    const scoped: CloneSpec = { ...spec, addDirs: [] };
    return runner.run(scoped, index, ctx);
  }

  private async provisionWorktree(spec: CloneSpec, index: number): Promise<Box> {
    const root = this.opts.repoRoot ?? process.cwd();
    const base = this.opts.workdirBase ?? `${root}/.itachi-worktrees`;
    const safeKey = spec.key.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${base}/${safeKey}-${index}`;

    // The path is deterministic per (job,role,index), so a crash on a prior run
    // can leave a stale worktree that would make `add` fail forever. Clear any
    // stale registration/dir first (best effort) before adding.
    await this.exec("git", ["-C", root, "worktree", "prune"]);
    await this.exec("git", ["-C", root, "worktree", "remove", "--force", path]);

    const add = await this.exec("git", ["-C", root, "worktree", "add", "--detach", path, "HEAD"]);
    if (add.code !== 0) {
      throw new Error(`git worktree add failed: ${add.stderr.trim() || `exit ${add.code}`}`);
    }

    return {
      cwd: path,
      dispose: async () => {
        const removed = await this.exec("git", ["-C", root, "worktree", "remove", "--force", path]);
        // If remove failed (e.g. busy), prune so the registration doesn't wedge
        // the next run of this key.
        if (removed.code !== 0) {
          await this.exec("git", ["-C", root, "worktree", "prune"]);
        }
      },
    };
  }
}
