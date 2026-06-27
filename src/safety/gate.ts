/**
 * Gate — routes proposed actions through policy → approval → broker.
 *
 * This is the one-way-door control. Clones return proposed actions in their
 * payload (`{ ..., actions: ActionRequest[] }`); the orchestrator runs them
 * through here. Everything fails closed: no approval channel + no broker means
 * nothing irreversible executes.
 */

import { type AuditSink, NullAuditSink, nowIso } from "./audit.ts";
import { type ActionPolicy, type ActionRequest, type Disposition, defaultPolicy } from "./policy.ts";
import { type ApprovalChannel, AutoDenyChannel } from "./approval.ts";
import type { ActionBroker, ActionResult } from "./broker.ts";
import type { CloneResult } from "../core/result.ts";

export interface SafetyConfig {
  policy?: ActionPolicy;
  approval?: ApprovalChannel;
  broker?: ActionBroker;
  audit?: AuditSink;
  /** Kill switch — aborting cancels in-flight clones (see runner/orchestrator). */
  signal?: AbortSignal;
}

export interface ActionOutcome {
  cloneKey: string;
  request: ActionRequest;
  disposition: Disposition;
  approved: boolean;
  executed: boolean;
  result?: ActionResult;
}

/** Pull the proposed-actions array out of a clone's payload, if present. */
export function extractActions(payload: unknown): ActionRequest[] {
  if (payload && typeof payload === "object") {
    const actions = (payload as { actions?: unknown }).actions;
    if (Array.isArray(actions)) return actions as ActionRequest[];
  }
  return [];
}

/** Classify, gate, and (if approved) execute every action proposed by clones. */
export async function processActions(
  results: CloneResult[],
  safety: SafetyConfig = {},
): Promise<ActionOutcome[]> {
  const policy = safety.policy ?? defaultPolicy();
  const approval = safety.approval ?? new AutoDenyChannel();
  const audit = safety.audit ?? new NullAuditSink();
  const outcomes: ActionOutcome[] = [];

  for (const result of results) {
    for (const action of extractActions(result.payload)) {
      await audit.record({
        ts: nowIso(),
        type: "action_request",
        cloneKey: result.key,
        data: { kind: action.kind, summary: action.summary },
      });

      const disposition = policy.classify(action);
      let approved = disposition === "auto";
      if (disposition === "approve") approved = await approval.request(action);

      let executed = false;
      let execResult: ActionResult | undefined;
      if (approved && safety.broker) {
        execResult = await safety.broker.execute(action);
        executed = execResult.ok;
      }

      await audit.record({
        ts: nowIso(),
        type: "action_decision",
        cloneKey: result.key,
        data: { kind: action.kind, disposition, approved, executed, error: execResult?.error },
      });

      outcomes.push({ cloneKey: result.key, request: action, disposition, approved, executed, result: execResult });
    }
  }
  return outcomes;
}
