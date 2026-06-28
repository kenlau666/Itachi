import test from "node:test";
import assert from "node:assert/strict";
import { compileCases } from "../src/verify/cases.ts";
import { runGradient } from "../src/verify/gradient.ts";
import type { CloneSpec } from "../src/core/clone.ts";
import type { CloneResult } from "../src/core/result.ts";

interface CasesPayload {
  cases: { input: string; expected: string; rationale?: string }[];
}

function envelope(
  status: CloneResult<CasesPayload>["status"],
  payload: CasesPayload | null,
): CloneResult<CasesPayload> {
  return {
    key: "verify/compiler/0",
    role: "compiler",
    status,
    payload,
    error: status === "ok" ? null : "boom",
    meta: { model: "sonnet", costUsd: 0, durationMs: 0, numTurns: 0, sessionId: null, attempts: 1 },
  };
}

test("compileCases returns the compiled cases and builds a tool-less, schema'd spec", async () => {
  let captured: CloneSpec | null = null;
  const fakeRun = async (spec: CloneSpec) => {
    captured = spec;
    return envelope("ok", { cases: [{ input: "+2", expected: "register:2", rationale: "join w/ qty" }] });
  };

  const { cases, result } = await compileCases("Detect join intent from group messages.", {
    count: 5,
    run: fakeRun,
  });

  assert.equal(result.status, "ok");
  assert.equal(cases.length, 1);
  assert.equal(cases[0].expected, "register:2");
  // Spec discipline: no tools, schema attached, criteria threaded into the prompt.
  assert.deepEqual(captured!.tools, []);
  assert.ok(captured!.outputSchema);
  assert.equal(captured!.role, "compiler");
  assert.match(captured!.prompt, /Detect join intent/);
});

test("compileCases surfaces a failed envelope and yields no cases (never silently empty)", async () => {
  const { cases, result } = await compileCases("x", { run: async () => envelope("failed", null) });
  assert.equal(result.status, "failed");
  assert.deepEqual(cases, []);
});

test("runGradient scores pass/fail and computes passRate", async () => {
  const cases = [
    { input: "+2", expected: "register:2" },
    { input: "im in", expected: "register:1" },
    { input: "hello", expected: "none" },
  ];
  const target = (input: string) => {
    if (input === "+2") return "register:2";
    if (input === "im in") return "register:1";
    return "register:1"; // wrong for "hello"
  };

  const g = await runGradient(cases, target);
  assert.equal(g.total, 3);
  assert.equal(g.passed, 2);
  assert.equal(g.failed, 1);
  assert.ok(Math.abs(g.passRate - 2 / 3) < 1e-9);
  assert.equal(g.failures.length, 1);
  assert.equal(g.failures[0].case.input, "hello");
});

test("runGradient treats a throwing target as a failed case, not a crash", async () => {
  const g = await runGradient([{ input: "boom", expected: "ok" }], () => {
    throw new Error("kaboom");
  });
  assert.equal(g.passed, 0);
  assert.equal(g.failures[0].error, "kaboom");
  assert.equal(g.failures[0].actual, null);
});

test("runGradient on no cases yields passRate 0", async () => {
  const g = await runGradient([], () => "x");
  assert.equal(g.total, 0);
  assert.equal(g.passRate, 0);
});

test("runGradient honors a custom compare (case-insensitive)", async () => {
  const ci = (e: string, a: string) => e.trim().toLowerCase() === a.trim().toLowerCase();
  const g = await runGradient([{ input: "x", expected: "HELLO" }], () => "hello", { compare: ci });
  assert.equal(g.passed, 1);
});
