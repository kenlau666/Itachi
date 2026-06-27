/**
 * Depth guard — enforces OpenClaw's depth-limit 2 (clones cannot spawn clones).
 *
 * The orchestrator runs at depth 0. Each clone it spawns inherits
 * ITACHI_DEPTH=1 in its environment. If a clone tried to use this library to
 * spawn its own clones, `assertCanSpawn` would throw. In practice clones are
 * `claude -p` processes with a scoped toolset and no access to the library, so
 * this is a belt-and-suspenders backstop, not the only line of defense.
 */

import { defaults } from "../config/defaults.ts";

const ENV_KEY = "ITACHI_DEPTH";

export function currentDepth(): number {
  const raw = process.env[ENV_KEY];
  const n = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function assertCanSpawn(limit: number = defaults.depthLimit): void {
  const depth = currentDepth();
  if (depth >= limit) {
    throw new Error(
      `Itachi depth limit reached (${depth}/${limit}); clones cannot spawn clones.`,
    );
  }
}

/** Environment overlay for a spawned child, incrementing the depth counter. */
export function childDepthEnv(): Record<string, string> {
  return { [ENV_KEY]: String(currentDepth() + 1) };
}
