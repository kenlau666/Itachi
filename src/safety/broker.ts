/**
 * Action broker — the ONLY component that holds real credentials and touches
 * the outside world. Clones never see a usable secret; they propose actions and
 * the broker (after the gate approves) executes them. Revoking the broker's
 * credentials is a single point of control.
 */

import type { ActionRequest } from "./policy.ts";

export interface ActionResult {
  ok: boolean;
  output?: unknown;
  error?: string;
}

export type ActionHandler = (action: ActionRequest) => Promise<ActionResult> | ActionResult;

export interface ActionBroker {
  execute(action: ActionRequest): Promise<ActionResult>;
}

/**
 * Maps action kinds to handlers. Each handler closes over whatever credential
 * it needs (a token, an API client) — that secret stays inside the broker
 * process and is never exposed to a clone.
 */
export class HandlerBroker implements ActionBroker {
  private handlers: Record<string, ActionHandler>;
  constructor(handlers: Record<string, ActionHandler>) {
    this.handlers = handlers;
  }
  async execute(action: ActionRequest): Promise<ActionResult> {
    const handler = this.handlers[action.kind];
    if (!handler) return { ok: false, error: `no handler registered for kind "${action.kind}"` };
    try {
      return await handler(action);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
