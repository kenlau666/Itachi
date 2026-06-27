import test from "node:test";
import assert from "node:assert/strict";
import { defaultPolicy } from "../src/safety/policy.ts";
import {
  AutoApproveChannel,
  AutoDenyChannel,
  CallbackChannel,
} from "../src/safety/approval.ts";
import { HandlerBroker } from "../src/safety/broker.ts";
import { processActions, extractActions } from "../src/safety/gate.ts";
import { MemoryAuditSink } from "../src/safety/audit.ts";
import { CliRunner } from "../src/runners/cli.ts";
import type { CloneResult } from "../src/core/result.ts";
import type { ActionRequest } from "../src/safety/policy.ts";

function resultWithActions(actions: ActionRequest[]): CloneResult {
  return {
    key: "job/exec/0",
    role: "exec",
    status: "ok",
    payload: { actions },
    error: null,
    meta: { model: "haiku", costUsd: 0, durationMs: 1, numTurns: 1, sessionId: null, attempts: 1 },
  };
}

const push: ActionRequest = { id: "1", kind: "git.push", summary: "push to main" };
const sandboxWrite: ActionRequest = { id: "2", kind: "fs.write.sandbox", summary: "write temp" };

test("defaultPolicy: auto for reversible kinds, approve for the rest", () => {
  const p = defaultPolicy();
  assert.equal(p.classify(sandboxWrite), "auto");
  assert.equal(p.classify(push), "approve"); // fail closed
});

test("defaultPolicy: denies kinds outside the capability allowlist", () => {
  const p = defaultPolicy({ allowedKinds: ["fs.read"] });
  assert.equal(p.classify(push), "deny");
  assert.equal(p.classify({ id: "3", kind: "fs.read", summary: "read" }), "auto"); // fs.read is a default reversible
});

test("defaultPolicy: ignores the clone's self-reported reversible flag", () => {
  const p = defaultPolicy();
  // A clone claiming an irreversible action is reversible must NOT get auto.
  assert.equal(p.classify({ ...push, reversible: true }), "approve");
});

test("gate fails closed: one-way door denied with no approval channel/broker", async () => {
  const outcomes = await processActions([resultWithActions([push])]);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].disposition, "approve");
  assert.equal(outcomes[0].approved, false);
  assert.equal(outcomes[0].executed, false);
});

test("gate executes an approved action through the broker", async () => {
  let pushed = false;
  const broker = new HandlerBroker({
    "git.push": () => {
      pushed = true;
      return { ok: true, output: "pushed" };
    },
  });
  const outcomes = await processActions([resultWithActions([push])], {
    approval: new AutoApproveChannel(),
    broker,
  });
  assert.equal(outcomes[0].approved, true);
  assert.equal(outcomes[0].executed, true);
  assert.equal(pushed, true);
});

test("gate auto-executes reversible actions without asking for approval", async () => {
  let asked = false;
  const approval = new CallbackChannel(() => {
    asked = true;
    return false;
  });
  const broker = new HandlerBroker({ "fs.write.sandbox": () => ({ ok: true }) });
  const outcomes = await processActions([resultWithActions([sandboxWrite])], { approval, broker });
  assert.equal(outcomes[0].disposition, "auto");
  assert.equal(outcomes[0].executed, true);
  assert.equal(asked, false, "auto actions must not consult the approval channel");
});

test("gate records request + decision audit events per action", async () => {
  const audit = new MemoryAuditSink();
  await processActions([resultWithActions([push, sandboxWrite])], {
    approval: new AutoDenyChannel(),
    audit,
  });
  assert.equal(audit.events.filter((e) => e.type === "action_request").length, 2);
  assert.equal(audit.events.filter((e) => e.type === "action_decision").length, 2);
});

test("HandlerBroker: missing handler and throwing handler both return ok:false", async () => {
  const broker = new HandlerBroker({
    boom: () => {
      throw new Error("kaboom");
    },
  });
  assert.deepEqual(await broker.execute({ id: "x", kind: "unknown", summary: "" }), {
    ok: false,
    error: 'no handler registered for kind "unknown"',
  });
  const thrown = await broker.execute({ id: "y", kind: "boom", summary: "" });
  assert.equal(thrown.ok, false);
  assert.match(thrown.error ?? "", /kaboom/);
});

test("extractActions returns [] when payload has no actions", () => {
  assert.deepEqual(extractActions({ summary: "no actions here" }), []);
  assert.deepEqual(extractActions("a string"), []);
  assert.deepEqual(extractActions(null), []);
});

test("CliRunner emits spawn + result audit events (dry-run, no tokens)", async () => {
  const audit = new MemoryAuditSink();
  const runner = new CliRunner({ dryRun: true });
  const res = await runner.run(
    { key: "k", role: "exec", model: "haiku", prompt: "hi", tools: ["Read"] },
    0,
    { audit },
  );
  assert.equal(res.status, "ok");
  assert.equal(audit.events.filter((e) => e.type === "spawn").length, 1);
  assert.equal(audit.events.filter((e) => e.type === "result").length, 1);
  // Spawn audit must not leak the prompt body — only its length.
  const spawn = audit.events.find((e) => e.type === "spawn");
  assert.equal(spawn?.data.promptChars, 2);
  assert.equal("prompt" in (spawn?.data ?? {}), false);
});
