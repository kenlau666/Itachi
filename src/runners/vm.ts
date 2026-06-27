/**
 * VM / cloud sandbox isolation (Phase 5) — the strongest tier.
 *
 * There is no universal "run this in a microVM/cloud sandbox" CLI, so this is a
 * PROVIDER SEAM, not a hardcoded integration. You supply a `VmProvider` for
 * your environment (Fly Machines, Fargate, Firecracker, gVisor, e2b, Modal, …);
 * the framework wraps the clone's `claude` invocation through it and tears the
 * sandbox down on abort/timeout. `CommandVmProvider` is a generic reference
 * adapter for any launcher CLI/script.
 *
 * This is the cloud on-ramp: the container tier (Phase 4) already runs on a
 * cloud orchestrator; the VM tier is for true single-tenant kernel isolation.
 */

import { spawn } from "node:child_process";
import type { CloneSpec } from "../core/clone.ts";

export interface VmLaunchContext {
  /** Stable per-clone sandbox name, for launch and teardown to share. */
  name: string;
  spec: CloneSpec;
}

export interface VmProvider {
  /**
   * Wrap the clone's `claude` argv into a local command that launches it in the
   * remote sandbox and streams the clone's JSON stdout back. Return [cmd, args].
   */
  wrap(cli: string, claudeArgs: string[], ctx: VmLaunchContext): [string, string[]];
  /** Tear the named sandbox down (called on abort/timeout). Best-effort. */
  teardown?(name: string): void | Promise<void>;
}

export interface CommandVmConfig {
  /**
   * Launcher argv that runs an ephemeral sandbox and execs a command inside it.
   * The token `{name}` is replaced with the per-clone sandbox name. The clone's
   * `claude` command is appended after this prefix.
   * e.g. ["flyctl","machine","run","--rm","--name","{name}","my/clone-img"]
   */
  launcher: string[];
  /**
   * Teardown argv; `{name}` is replaced with the sandbox name.
   * e.g. ["flyctl","machine","stop","{name}"]
   */
  teardown?: string[];
}

function sub(args: string[], name: string): string[] {
  return args.map((a) => a.replaceAll("{name}", name));
}

/** Generic provider that shells out to a launcher command. Provider-agnostic. */
export class CommandVmProvider implements VmProvider {
  private cfg: CommandVmConfig;
  private exec: (cmd: string, args: string[]) => void;

  constructor(cfg: CommandVmConfig, exec?: (cmd: string, args: string[]) => void) {
    if (!cfg.launcher || cfg.launcher.length === 0) {
      throw new Error("CommandVmProvider requires a non-empty launcher argv");
    }
    this.cfg = cfg;
    this.exec =
      exec ??
      ((cmd, args) => {
        try {
          const child = spawn(cmd, args, { stdio: "ignore", detached: true });
          child.unref();
        } catch {
          /* best effort teardown */
        }
      });
  }

  wrap(cli: string, claudeArgs: string[], ctx: VmLaunchContext): [string, string[]] {
    const launched = sub(this.cfg.launcher, ctx.name);
    const [cmd, ...rest] = launched;
    return [cmd, [...rest, cli, ...claudeArgs]];
  }

  teardown(name: string): void {
    if (!this.cfg.teardown || this.cfg.teardown.length === 0) return;
    const [cmd, ...rest] = sub(this.cfg.teardown, name);
    this.exec(cmd, rest);
  }
}
