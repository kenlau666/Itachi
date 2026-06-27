import test from "node:test";
import assert from "node:assert/strict";
import { runPool, runWaves } from "../src/core/scheduler.ts";
import type { CloneSpec } from "../src/core/clone.ts";
import type { CloneResult } from "../src/core/result.ts";

function specs(n: number): CloneSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    key: `k${i}`,
    role: "x",
    model: "haiku",
    prompt: "p",
  }));
}

function okResult(spec: CloneSpec, payload: unknown): CloneResult {
  return {
    key: spec.key,
    role: spec.role,
    status: "ok",
    payload,
    error: null,
    meta: { model: spec.model, costUsd: 0, durationMs: 1, numTurns: 1, sessionId: null, attempts: 1 },
  };
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("runPool never exceeds the concurrency cap and refills", async () => {
  let active = 0;
  let peak = 0;
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> => {
    active++;
    peak = Math.max(peak, active);
    await delay(5);
    active--;
    return okResult(spec, i);
  };
  const results = await runPool(specs(20), runFn, { maxConcurrency: 5 });
  assert.equal(results.length, 20);
  assert.ok(peak <= 5, `peak concurrency was ${peak}, expected <= 5`);
  assert.equal(peak, 5, "with 20 tasks and cap 5, peak should reach 5 (proves refill)");
});

test("runPool returns results in input order", async () => {
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> => {
    // Finish in reverse order to prove ordering is by index, not completion.
    await delay((20 - i) * 2);
    return okResult(spec, i);
  };
  const results = await runPool(specs(8), runFn, { maxConcurrency: 4 });
  assert.deepEqual(results.map((r) => r.payload), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("runPool isolates a throwing runFn as a failed envelope", async () => {
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> => {
    if (i === 2) throw new Error("boom");
    return okResult(spec, i);
  };
  const results = await runPool(specs(5), runFn, { maxConcurrency: 2 });
  assert.equal(results[2].status, "failed");
  assert.match(results[2].error ?? "", /boom/);
  assert.equal(results.filter((r) => r.status === "ok").length, 4);
});

test("runPool handles empty input", async () => {
  const results = await runPool([], async () => {
    throw new Error("should not run");
  });
  assert.deepEqual(results, []);
});

test("runWaves processes all items in barrier batches", async () => {
  const observedWaves: number[][] = [];
  let current: number[] = [];
  let inFlight = 0;
  const runFn = async (spec: CloneSpec, i: number): Promise<CloneResult> => {
    inFlight++;
    current.push(i);
    await delay(5);
    inFlight--;
    if (inFlight === 0) {
      observedWaves.push(current);
      current = [];
    }
    return okResult(spec, i);
  };
  const results = await runWaves(specs(7), runFn, { maxConcurrency: 3 });
  assert.equal(results.length, 7);
  assert.deepEqual(results.map((r) => r.payload), [0, 1, 2, 3, 4, 5, 6]);
  // 7 items, batch size 3 => waves of [3,3,1]
  assert.deepEqual(observedWaves.map((w) => w.length), [3, 3, 1]);
});
