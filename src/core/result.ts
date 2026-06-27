/**
 * The CloneResult envelope — the resolution to the "failure semantics" problem.
 *
 * Every clone execution yields exactly one envelope. A clone that crashes,
 * times out, or returns nothing produces a non-`ok` envelope with `payload:
 * null` — it is NEVER silently empty. The orchestrator's merge step receives
 * the full set and decides what to do with the failures.
 */

export type CloneStatus =
  | "ok"
  | "failed"
  | "timeout"
  | "empty"
  | "invalid_schema"
  | "budget_exceeded";

export interface CloneMeta {
  model: string;
  costUsd: number;
  durationMs: number;
  numTurns: number;
  sessionId: string | null;
  /** Which attempt produced this result (1-based). */
  attempts: number;
}

export interface CloneResult<T = unknown> {
  /** The declared output key — where this lands in the orchestrator's store. */
  key: string;
  role: string;
  status: CloneStatus;
  /** Validated structured output when `status === "ok"`, else null. */
  payload: T | null;
  error: string | null;
  meta: CloneMeta;
  /** Populated only in dry-run mode: the exact `claude` argv that would run. */
  argv?: string[];
}

/** Narrowing guard: true only when the clone succeeded with a payload. */
export function isOk<T>(r: CloneResult<T>): r is CloneResult<T> & { payload: T } {
  return r.status === "ok" && r.payload !== null && r.payload !== undefined;
}

/** Build a non-ok envelope with zeroed metadata. Used by runner and scheduler. */
export function failedResult<T = unknown>(
  key: string,
  role: string,
  model: string,
  status: CloneStatus,
  error: string,
  attempts = 1,
): CloneResult<T> {
  return {
    key,
    role,
    status,
    payload: null,
    error,
    meta: {
      model,
      costUsd: 0,
      durationMs: 0,
      numTurns: 0,
      sessionId: null,
      attempts,
    },
  };
}
