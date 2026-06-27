import test from "node:test";
import assert from "node:assert/strict";
import { buildArgs, interpretOutput, runClone } from "../src/core/runner.ts";
import type { CloneSpec } from "../src/core/clone.ts";

const baseSpec: CloneSpec = {
  key: "job/executor/0",
  role: "executor",
  model: "haiku",
  prompt: "summarize this",
  systemPrompt: "you are an executor",
  tools: ["Read", "Grep"],
  addDirs: ["/tmp/a", "/tmp/b"],
  outputSchema: { type: "object", properties: { x: { type: "string" } } },
  maxBudgetUsd: 0.25,
};

function outcome(over: Partial<Parameters<typeof interpretOutput>[1]> = {}) {
  return {
    stdout: "",
    stderr: "",
    code: 0,
    timedOut: false,
    spawnError: null,
    ...over,
  };
}

test("buildArgs maps the spec to the expected claude flags", () => {
  const args = buildArgs(baseSpec);
  assert.deepEqual(args.slice(0, 6), ["-p", "summarize this", "--output-format", "json", "--model", "haiku"]);
  assert.ok(args.includes("--no-session-persistence"));

  const pmIdx = args.indexOf("--permission-mode");
  assert.equal(args[pmIdx + 1], "bypassPermissions");

  const sysIdx = args.indexOf("--append-system-prompt");
  assert.equal(args[sysIdx + 1], "you are an executor");

  const schemaIdx = args.indexOf("--json-schema");
  assert.equal(args[schemaIdx + 1], JSON.stringify(baseSpec.outputSchema));

  const toolsIdx = args.indexOf("--tools");
  assert.equal(args[toolsIdx + 1], "Read,Grep");

  const dirIdx = args.indexOf("--add-dir");
  assert.deepEqual(args.slice(dirIdx + 1, dirIdx + 3), ["/tmp/a", "/tmp/b"]);

  const budgetIdx = args.indexOf("--max-budget-usd");
  assert.equal(args[budgetIdx + 1], "0.25");
});

test("buildArgs emits an empty --tools when no tools are scoped", () => {
  const args = buildArgs({ key: "k", role: "r", model: "haiku", prompt: "p" });
  const toolsIdx = args.indexOf("--tools");
  assert.equal(args[toolsIdx + 1], "");
});

test("interpretOutput: success with structured payload", () => {
  const stdout = JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    result: { x: "hello" },
    total_cost_usd: 0.012,
    num_turns: 3,
    duration_ms: 1500,
    session_id: "sess-1",
  });
  const r = interpretOutput(baseSpec, outcome({ stdout }), 1, 999);
  assert.equal(r.status, "ok");
  assert.deepEqual(r.payload, { x: "hello" });
  assert.equal(r.meta.costUsd, 0.012);
  assert.equal(r.meta.numTurns, 3);
  assert.equal(r.meta.durationMs, 1500);
  assert.equal(r.meta.sessionId, "sess-1");
});

test("interpretOutput: result delivered as a JSON string is parsed", () => {
  const stdout = JSON.stringify({ subtype: "success", is_error: false, result: '{"x":"y"}' });
  const r = interpretOutput(baseSpec, outcome({ stdout }), 1, 10);
  assert.equal(r.status, "ok");
  assert.deepEqual(r.payload, { x: "y" });
});

test("interpretOutput: empty result => empty status", () => {
  const stdout = JSON.stringify({ subtype: "success", is_error: false, result: "" });
  const r = interpretOutput(baseSpec, outcome({ stdout }), 1, 10);
  assert.equal(r.status, "empty");
  assert.equal(r.payload, null);
});

test("interpretOutput: budget error => budget_exceeded", () => {
  const stdout = JSON.stringify({ is_error: true, subtype: "error_max_budget" });
  const r = interpretOutput(baseSpec, outcome({ stdout, code: 1 }), 1, 10);
  assert.equal(r.status, "budget_exceeded");
  assert.equal(r.payload, null);
});

test("interpretOutput: timeout => timeout status", () => {
  const r = interpretOutput(baseSpec, outcome({ timedOut: true }), 1, 10);
  assert.equal(r.status, "timeout");
});

test("interpretOutput: unparseable stdout => failed", () => {
  const r = interpretOutput(baseSpec, outcome({ stdout: "not json", stderr: "kaboom", code: 1 }), 1, 10);
  assert.equal(r.status, "failed");
  assert.match(r.error ?? "", /kaboom/);
});

test("interpretOutput: schema requested but non-object payload => invalid_schema", () => {
  const stdout = JSON.stringify({ subtype: "success", is_error: false, result: "plain text answer" });
  const r = interpretOutput(baseSpec, outcome({ stdout }), 1, 10);
  assert.equal(r.status, "invalid_schema");
});

test("runClone dry-run returns argv without spawning", async () => {
  const r = await runClone(baseSpec, { dryRun: true });
  assert.equal(r.status, "ok");
  assert.ok(Array.isArray(r.argv));
  assert.ok(r.argv!.includes("--json-schema"));
});
