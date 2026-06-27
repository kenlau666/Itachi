/**
 * The CloneRunner seam. Everything that *executes* a clone implements this, so
 * the scheduler and orchestrator never care whether a clone runs on the host,
 * in a worktree, in a container, or (later) in a cloud sandbox.
 */

import type { CloneSpec } from "./clone.ts";
import type { CloneResult } from "./result.ts";
import type { AuditSink } from "../safety/audit.ts";

export interface RunContext {
  /** Kill switch — abort to cancel an in-flight clone. */
  signal?: AbortSignal;
  /** Append-only event log. */
  audit?: AuditSink;
  /** Working directory for the clone process (the sandbox sets this so the
   *  clone's project root IS the isolation boundary, not just an extra dir). */
  cwd?: string;
}

export interface CloneRunner {
  run(spec: CloneSpec, index: number, ctx?: RunContext): Promise<CloneResult>;
}
