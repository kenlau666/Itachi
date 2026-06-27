/**
 * Container isolation (Phase 4) — the real security boundary.
 *
 * Wraps a clone's `claude` invocation in `docker run …` (or podman) so it runs
 * with its own filesystem, NO host secrets in its env, resource caps, and a
 * controllable network. `buildContainerArgs` is a pure function so the argv is
 * fully unit-testable without a container runtime.
 *
 * EGRESS NOTE: a `claude` clone must reach the Anthropic API, so `network:
 * "none"` would break it (use that only for sealed non-model compute). True
 * egress allow-listing = point `network` at a pre-created network whose only
 * permitted destination is the model endpoint (proxy/firewall recipe in
 * docker/README.md). Omitting `network` uses the runtime default (egress open);
 * isolation of filesystem/secrets/process still applies. See docs/safety.md.
 */

import type { CommandWrapper } from "../core/runner.ts";

export interface ContainerMount {
  hostPath: string;
  /** Mount point inside the container. Default "/work". */
  containerPath?: string;
  readOnly?: boolean;
}

export interface ContainerConfig {
  runtime?: "docker" | "podman";
  image?: string;
  /** Pre-created network name for egress control. Omit = runtime default. */
  network?: string;
  memory?: string; // e.g. "512m"
  cpus?: string; // e.g. "1"
  /** Process cap (anti fork-bomb). Default 256. */
  pidsLimit?: number;
  /** Host dir mounted read-only at /root/.claude to supply model auth. */
  authMount?: string;
  /** Env var NAMES passed through from the host (values not embedded here). */
  passEnv?: string[];
  /** Work dir mounted in; defaults to the spec's first addDir → /work. */
  workMount?: ContainerMount;
  /** Escape hatch for extra runtime args (inserted before the image). */
  extraArgs?: string[];
}

export const DEFAULT_IMAGE = "itachi-clone:latest";
export const DEFAULT_PIDS_LIMIT = 256;

/** Pure: turn a container config + clone argv into a runtime invocation.
 *  `name` (when given) lets the kill switch target the container directly via
 *  `docker kill <name>` — SIGKILLing the client does not stop the container. */
export function buildContainerArgs(
  cfg: ContainerConfig,
  mount: ContainerMount | null,
  cli: string,
  claudeArgs: string[],
  name?: string,
): { cmd: string; args: string[] } {
  const runtime = cfg.runtime ?? "docker";
  // --init: reap zombies so a hung clone can't leave defunct PIDs.
  const args: string[] = ["run", "--rm", "--init"];

  if (name) args.push("--name", name);
  if (cfg.network) args.push("--network", cfg.network);
  if (cfg.memory) args.push("--memory", cfg.memory);
  if (cfg.cpus) args.push("--cpus", cfg.cpus);
  args.push("--pids-limit", String(cfg.pidsLimit ?? DEFAULT_PIDS_LIMIT));

  if (mount) {
    const cp = mount.containerPath ?? "/work";
    args.push("-v", `${mount.hostPath}:${cp}${mount.readOnly ? ":ro" : ""}`, "-w", cp);
  }
  if (cfg.authMount) args.push("-v", `${cfg.authMount}:/root/.claude:ro`);
  for (const name of cfg.passEnv ?? []) args.push("-e", name);
  if (cfg.extraArgs) args.push(...cfg.extraArgs);

  args.push(cfg.image ?? DEFAULT_IMAGE);
  args.push(cli, ...claudeArgs);
  return { cmd: runtime, args };
}

export function containerWrapper(
  cfg: ContainerConfig,
  mount: ContainerMount | null,
  name?: string,
): CommandWrapper {
  return (cli, claudeArgs) => {
    const { cmd, args } = buildContainerArgs(cfg, mount, cli, claudeArgs, name);
    return [cmd, args];
  };
}
