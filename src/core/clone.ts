/**
 * The Clone spec — a declarative description of one unit of work.
 *
 * A Clone is stateless: it is spawned, does its one job, writes its structured
 * output, and dispels. The spec carries everything needed to spawn it and
 * everything the orchestrator needs to find its output afterwards (`key`).
 */

import type { ModelAlias } from "../config/models.ts";

/** Where a clone executes. See docs/safety.md. `worktree` is reversibility, NOT
 *  a security boundary; `container`/`vm` (Phases 4/5) are the real isolation. */
export type IsolationLevel = "inherit" | "worktree" | "container" | "vm";

/** Declared capabilities — default deny. Enforced by the sandbox + broker. */
export interface Capabilities {
  fs?: { read?: string[]; write?: string[] };
  /** Network host allowlist (egress). */
  net?: string[];
  /** Secret names the broker may use on this clone's behalf (never inlined). */
  secrets?: string[];
}

export interface CloneSpec {
  /**
   * Unique key. The orchestrator stores this clone's result under this key, so
   * keys are declared before spawn and never improvised (principle #4).
   */
  key: string;
  /** Role name — for reporting and default lookups. */
  role: string;
  /** Model alias or full id. Cheap for grunt work, frontier for judgment. */
  model: ModelAlias;
  /** The unit-of-work prompt. One clone, one unit of work (principle #1). */
  prompt: string;
  /** Appended to the default system prompt — the role's persona. */
  systemPrompt?: string;
  /**
   * Minimal tool scope. Maps to `--tools` (the set of built-in tools available
   * to the clone). Omitted or empty => the clone gets no tools. A clone cannot
   * acquire tools outside this set (principle #2).
   */
  tools?: string[];
  /** Directories the clone may touch. Maps to `--add-dir`. */
  addDirs?: string[];
  /** JSON Schema for the clone's structured output. Maps to `--json-schema`. */
  outputSchema?: Record<string, unknown>;
  /** Hard wall-clock cap; process killed on expiry => status "timeout". */
  timeoutMs?: number;
  /** Cost ceiling. Maps to `--max-budget-usd`. */
  maxBudgetUsd?: number;
  /** Total tries (1 = no retry). Transient failures (failed/timeout) retry. */
  maxAttempts?: number;
  /** Isolation boundary for this clone. Defaults to the job/framework default. */
  isolation?: IsolationLevel;
  /** Declared capabilities (default deny). Enforced by sandbox + broker. */
  capabilities?: Capabilities;
}

/** Assert that a batch of clones has unique output keys before spawning. */
export function assertUniqueKeys(specs: CloneSpec[]): void {
  const seen = new Set<string>();
  for (const spec of specs) {
    if (seen.has(spec.key)) {
      throw new Error(`Duplicate clone key "${spec.key}" — keys must be unique within a job.`);
    }
    seen.add(spec.key);
  }
}
