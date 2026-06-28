/**
 * runGradient — the altimeter. Runs a target function over compiled cases and
 * scores pass/fail, producing a `passRate` you watch DURING iteration (the
 * progress gradient) plus the failing cases a worker should fix next.
 *
 * Pure: no CLI, no tokens, fully deterministic. One throwing case never sinks the
 * run (it scores as a failure), mirroring the pool's "one bad clone never rejects
 * the whole pool".
 */

import type { TestCase } from "./cases.ts";

/** Decides whether an actual output satisfies a case's expectation. */
export type CompareFn = (expected: string, actual: string) => boolean;

/** The target under test: maps a case input to its actual output. */
export type Target = (input: string) => string | Promise<string>;

export interface CaseRun {
  case: TestCase;
  /** The target's output, or null if it threw. */
  actual: string | null;
  passed: boolean;
  /** Set when the target threw on this case. */
  error: string | null;
}

export interface Gradient {
  total: number;
  passed: number;
  failed: number;
  /** 0..1 — the altimeter reading. Watch it climb toward 1 across iterations. */
  passRate: number;
  runs: CaseRun[];
  /** Convenience: the subset that did not pass — what to fix next. */
  failures: CaseRun[];
}

/** Default comparison: exact match after trimming. Override for fuzzier checks. */
export const exactCompare: CompareFn = (expected, actual) => expected.trim() === actual.trim();

export interface GradientOptions {
  compare?: CompareFn;
}

/** Score a target against compiled cases. */
export async function runGradient(
  cases: TestCase[],
  target: Target,
  opts: GradientOptions = {},
): Promise<Gradient> {
  const compare = opts.compare ?? exactCompare;
  const runs: CaseRun[] = [];

  for (const c of cases) {
    try {
      const actual = await target(c.input);
      runs.push({ case: c, actual, passed: compare(c.expected, actual), error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      runs.push({ case: c, actual: null, passed: false, error: message });
    }
  }

  const total = runs.length;
  const passed = runs.filter((r) => r.passed).length;
  return {
    total,
    passed,
    failed: total - passed,
    passRate: total === 0 ? 0 : passed / total,
    runs,
    failures: runs.filter((r) => !r.passed),
  };
}
