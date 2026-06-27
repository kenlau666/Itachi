/**
 * Gate — routes proposed actions through policy → approval → broker.
 *
 * This is the one-way-door control. Clones return proposed actions in their
 * payload (`{ ..., actions: ActionRequest[] }`); the orchestrator runs them
 * through here. Everything fails closed: no approval channel + no broker means
 * nothing irreversible executes.
 */

import { type AuditSink, NullAuditSink, nowIso, safeRecord } from "./audit.ts";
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

/** Hard cap on proposed actions per clone — a clone can't force an unbounded
 *  loop (DoS) by returning a giant actions array. Excess is dropped, which is
 *  fail-closed: a dropped action simply never executes. */
export const MAX_ACTIONS_PER_CLONE = 50;

/**
 * Pull the proposed-actions array out of a clone's payload. The payload is
 * untrusted (clone-authored), so each element is validated: only objects with a
 * string `kind` survive. Null/primitive/kind-less entries are dropped, never
 * dereferenced.
 */
export function extractActions(payload: unknown): ActionRequest[] {
  if (payload && typeof payload === "object") {
    const actions = (payload as { actions?: unknown }).actions;
    if (Array.isArray(actions)) {
      return actions.filter(
        (a): a is ActionRequest =>
          !!a && typeof a === "object" && typeof (a as { kind?: unknown }).kind === "string",
      );
    }
  }
  return [];
}

/**
 * Classify, gate, and (if approved) execute every action proposed by clones.
 *
 * Hardened: (1) honors the kill switch — once `safety.signal` is aborted, every
 * remaining action is a hard deny; (2) one action's failure (a throwing
 * approval/broker/audit call) is caught and denied, never aborting the rest or
 * rejecting the job; (3) bounded per clone. Each action is always recorded.
 */
export async function processActions(
  results: CloneResult[],
  safety: SafetyConfig = {},
): Promise<ActionOutcome[]> {
  const policy = safety.policy ?? defaultPolicy();
  const approval = safety.approval ?? new AutoDenyChannel();
  const audit = safety.audit ?? new NullAuditSink();
  const outcomes: ActionOutcome[] = [];

  for (const result of results) {
    for (const action of extractActions(result.payload).slice(0, MAX_ACTIONS_PER_CLONE)) {
      const aborted = safety.signal?.aborted === true;
      let disposition: Disposition = "deny";
      let approved = false;
      let executed = false;
      let execResult: ActionResult | undefined;

      try {
        await safeRecord(audit, {
          ts: nowIso(),
          type: "action_request",
          cloneKey: result.key,
          data: { kind: action.kind, summary: action.summary },
        });

        if (!aborted) {
          disposition = policy.classify(action);
          approved = disposition === "auto";
          if (disposition === "approve") approved = await approval.request(action);
          if (approved && safety.broker) {
            execResult = await safety.broker.execute(action);
            executed = execResult.ok;
          }
        }
      } catch (err) {
        // Fail closed: any error in classify/approval/broker denies the action
        // and processing continues with the next one.
        disposition = "deny";
        approved = false;
        executed = false;
        execResult = { ok: false, error: err instanceof Error ? err.message : String(err) };
      }

      await safeRecord(audit, {
        ts: nowIso(),
        type: "action_decision",
        cloneKey: result.key,
        data: { kind: action.kind, disposition, approved, executed, aborted, error: execResult?.error },
      });

      outcomes.push({ cloneKey: result.key, request: action, disposition, approved, executed, result: execResult });
    }
  }
  return outcomes;
}
