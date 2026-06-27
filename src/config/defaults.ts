/**
 * Framework-wide defaults. Every value is overridable per job or per clone.
 *
 * `maxConcurrency` and `depthLimit` mirror the OpenClaw constraints, which in
 * turn mirror Claude Code's real limits (≤5 in flight, nesting depth 2).
 */

import type { IsolationLevel } from "../core/clone.ts";

export interface ItachiDefaults {
  /** Max clones in flight at once (sliding window, not a wave barrier). */
  maxConcurrency: number;
  /** Clones may not spawn clones beyond this depth. */
  depthLimit: number;
  /** Hard wall-clock cap per clone; process is killed on expiry. */
  timeoutMs: number;
  /** Cost ceiling per clone, passed to `--max-budget-usd`. */
  maxBudgetUsd: number;
  /** Total tries per clone (1 = no retry). Transient failures retry. */
  maxAttempts: number;
  /** Path/name of the claude CLI binary. */
  cliPath: string;
  /**
   * Permission mode for headless clones. `bypassPermissions` is the default
   * because clones run non-interactively (no TTY to answer a prompt) and are
   * already scoped by `tools`/`addDirs` at spawn time — that scope, not the
   * prompt, is the real safety boundary. Swap to `dontAsk` to deny anything
   * that would otherwise prompt (clones then can't use unlisted tools at all).
   */
  permissionMode: string;
  /**
   * Default isolation. Kept `inherit` for library back-compat (examples run on
   * the host). A high-autonomy self-clone deployment MUST set this explicitly
   * to `worktree` (interim) or `container` (real boundary, Phase 4). See
   * docs/safety.md — never grant secrets/network to an `inherit`/`worktree`
   * clone.
   */
  isolation: IsolationLevel;
}

export const defaults: ItachiDefaults = {
  maxConcurrency: 5,
  depthLimit: 2,
  timeoutMs: 5 * 60_000,
  maxBudgetUsd: 1.0,
  maxAttempts: 2,
  cliPath: process.env.ITACHI_CLAUDE_BIN ?? "claude",
  permissionMode: "bypassPermissions",
  isolation: "inherit",
};
