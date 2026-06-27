import test from "node:test";
import assert from "node:assert/strict";
import { processActions, extractActions, MAX_ACTIONS_PER_CLONE } from "../src/safety/gate.ts";
import { AutoApproveChannel, CallbackChannel } from "../src/safety/approval.ts";
import { HandlerBroker } from "../src/safety/broker.ts";
import { runClone } from "../src/core/runner.ts";
import { buildContainerArgs } from "../src/runners/container.ts";
import type { CloneResult } from "../src/core/result.ts";
import type { ActionRequest } from "../src/safety/policy.ts";

function withActions(actions: unknown[]): CloneResult {
  return {
    key: "job/exec/0",
    role: "exec",
    status: "ok",
    payload: { actions },
    error: null,
    meta: { model: "haiku", costUsd: 0, durationMs: 1, numTurns: 1, sessionId: null, attempts: 1 },
  };
}

const push: ActionRequest = { id: "1", kind: "git.push", summary: "push" };
const sandboxWrite: ActionRequest = { id: "2", kind: "fs.write.sandbox", summary: "write" };

// --- M2: malformed / unbounded action arrays ---

test("extractActions drops null/primitive/kind-less elements", () => {
  const valid = extractActions({ actions: [sandboxWrite, null, 5, { summary: "no kind" }, "x"] });
  assert.equal(valid.length, 1);
  assert.equal(valid[0].kind, "fs.write.sandbox");
});

test("processActions does not throw on a malformed action element", async () => {
  const outcomes = await processActions([withActions([sandboxWrite, null, {}])]);
  assert.equal(outcomes.length, 1); // only the valid action survives
});

test("processActions caps actions per clone", async () => {
  const many = Array.from({ length: MAX_ACTIONS_PER_CLONE + 20 }, (_, i) => ({
    id: String(i),
    kind: "fs.write.sandbox",
    summary: "x",
  }));
  const outcomes = await processActions([withActions(many)]);
  assert.equal(outcomes.length, MAX_ACTIONS_PER_CLONE);
});

// --- M2: a throwing approval/broker must not abort the loop or reject ---

test("processActions denies and continues when the approval channel throws", async () => {
  const approval = new CallbackChannel(() => {
    throw new Error("webhook down");
  });
  const broker = new HandlerBroker({ "git.push": () => ({ ok: true }) });
  const outcomes = await processActions([withActions([push, sandboxWrite])], { approval, broker });
  assert.equal(outcomes.length, 2, "loop continued past the throw");
  assert.equal(outcomes[0].disposition, "deny");
  assert.equal(outcomes[0].executed, false);
  assert.match(outcomes[0].result?.error ?? "", /webhook down/);
});

// --- H1: kill switch makes the gate deny everything ---

test("processActions hard-denies all actions once the signal is aborted", async () => {
  const ac = new AbortController();
  ac.abort();
  let brokerCalled = false;
  const broker = new HandlerBroker({
    "fs.write.sandbox": () => {
      brokerCalled = true;
      return { ok: true };
    },
  });
  const outcomes = await processActions([withActions([sandboxWrite, push])], {
    signal: ac.signal,
    broker,
    approval: new AutoApproveChannel(),
  });
  assert.equal(outcomes.length, 2);
  assert.ok(outcomes.every((o) => o.disposition === "deny" && !o.executed));
  assert.equal(brokerCalled, false, "no action executes after the kill switch fires");
});

// --- M1: retry loop must not spawn after the kill switch fires ---

test("runClone does not spawn when the signal is already aborted", async () => {
  const ac = new AbortController();
  ac.abort();
  let spawns = 0;
  const spawnImpl = (() => {
    spawns++;
    throw new Error("should never spawn");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
  const res = await runClone(
    { key: "k", role: "exec", model: "haiku", prompt: "p" },
    { signal: ac.signal, spawnImpl },
  );
  assert.equal(spawns, 0);
  assert.equal(res.status, "failed");
  assert.match(res.error ?? "", /aborted/);
});

// --- H2: container gets a name (so docker kill can target it) and --init ---

test("buildContainerArgs includes --init and a --name when named", () => {
  const { args } = buildContainerArgs({}, null, "claude", ["-p", "x"], "itachi-job_exec_0-0");
  assert.ok(args.includes("--init"));
  const nameIdx = args.indexOf("--name");
  assert.equal(args[nameIdx + 1], "itachi-job_exec_0-0");
});
