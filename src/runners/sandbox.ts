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
    if (level === "container" || level === "vm") {
      return failedResult(
        spec.key,
        spec.role,
        spec.model,
        "failed",
        `isolation "${level}" not implemented yet (Phase ${level === "container" ? 4 : 5}); use "worktree" or "inherit"`,
      );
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
      // Scope the clone to the worktree: it can only touch this directory.
      const scoped: CloneSpec = { ...spec, addDirs: [box.cwd] };
      return await this.opts.inner.run(scoped, index, ctx);
    } finally {
      await box.dispose();
    }
  }

  private async provisionWorktree(spec: CloneSpec, index: number): Promise<Box> {
    const root = this.opts.repoRoot ?? process.cwd();
    const base = this.opts.workdirBase ?? `${root}/.itachi-worktrees`;
    const safeKey = spec.key.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${base}/${safeKey}-${index}`;

    const add = await this.exec("git", ["-C", root, "worktree", "add", "--detach", path, "HEAD"]);
    if (add.code !== 0) {
      throw new Error(`git worktree add failed: ${add.stderr.trim() || `exit ${add.code}`}`);
    }

    return {
      cwd: path,
      dispose: async () => {
        await this.exec("git", ["-C", root, "worktree", "remove", "--force", path]);
      },
    };
  }
}
