import test from "node:test";
import assert from "node:assert/strict";
import { runJob, type Pattern } from "../src/core/orchestrator.ts";
import type { CloneSpec } from "../src/core/clone.ts";
import { type CloneResult, failedResult } from "../src/core/result.ts";

function specs(n: number): CloneSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    key: `t/exec/${i}`,
    role: "exec",
    model: "haiku",
    prompt: "p",
  }));
}

const pattern: Pattern<number> = {
  name: "test-pattern",
  decompose: (n) => specs(n),
};

function okResult(spec: CloneSpec, payload: unknown): CloneResult {
  return {
    key: spec.key,
    role: spec.role,
    status: "ok",
    payload,
    error: null,
    meta: { model: spec.model, costUsd: 0.01, durationMs: 100, numTurns: 1, sessionId: null, attempts: 1 },
  };
}

test("runJob stores results, surfaces failures in the report, and merges", async () => {
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> =>
    i === 1
      ? failedResult(spec.key, spec.role, spec.model, "timeout", "took too long")
      : okResult(spec, i);

  const { output, report, store } = await runJob<number, number, { count: number; failed: number }>({
    goal: 4,
    pattern,
    runFn,
    merge: (s, rep) => ({ count: s.ok().length, failed: rep.failed }),
  });

  assert.equal(report.total, 4);
  assert.equal(report.ok, 3);
  assert.equal(report.failed, 1);
  assert.equal(report.byStatus.timeout, 1);
  assert.equal(report.byStatus.ok, 3);
  assert.ok(Math.abs(report.totalCostUsd - 0.03) < 1e-9);

  // The failed clone is in the store, not silently dropped.
  assert.equal(store.get("t/exec/1")?.status, "timeout");
  assert.equal(store.failures().length, 1);

  assert.deepEqual(output, { count: 3, failed: 1 });
});

test("runJob rejects duplicate keys", async () => {
  const dupPattern: Pattern<unknown> = {
    name: "dup",
    decompose: () => [
      { key: "same", role: "r", model: "haiku", prompt: "a" },
      { key: "same", role: "r", model: "haiku", prompt: "b" },
    ],
  };
  await assert.rejects(
    runJob({ goal: null, pattern: dupPattern, runFn: async (s) => okResult(s, 1), merge: () => null }),
    /Duplicate clone key/,
  );
});

test("runJob merge receives the live store for cross-clone synthesis", async () => {
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> => okResult(spec, i * 10);
  const { output } = await runJob<number, number, number>({
    goal: 3,
    pattern,
    runFn,
    merge: (s) => s.payloads().reduce((a, b) => a + b, 0),
  });
  assert.equal(output, 0 + 10 + 20);
});
