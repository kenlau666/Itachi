/**
 * Approval channel — how a human (or automated gate) approves a one-way-door
 * action. An interface so the same gate works locally (terminal prompt) and in
 * the cloud (callback to a webhook / Slack / web UI). Default is fail-closed.
 */

import { createInterface } from "node:readline";
import type { ActionRequest } from "./policy.ts";

export interface ApprovalChannel {
  request(action: ActionRequest): Promise<boolean>;
}

/** Safe default: approves nothing. Wire a real channel to allow one-way doors. */
export class AutoDenyChannel implements ApprovalChannel {
  async request(): Promise<boolean> {
    return false;
  }
}

/** DANGER — tests/dev only. Approves everything. */
export class AutoApproveChannel implements ApprovalChannel {
  async request(): Promise<boolean> {
    return true;
  }
}

/**
 * Programmatic channel. Use for cloud deployments — back it with a webhook,
 * queue, or web UI that resolves the promise when a human decides.
 */
export class CallbackChannel implements ApprovalChannel {
  private fn: (action: ActionRequest) => Promise<boolean> | boolean;
  constructor(fn: (action: ActionRequest) => Promise<boolean> | boolean) {
    this.fn = fn;
  }
  async request(action: ActionRequest): Promise<boolean> {
    return this.fn(action);
  }
}

/** Local interactive prompt. Requires a TTY — for running on your own machine. */
export class CliPromptChannel implements ApprovalChannel {
  async request(action: ActionRequest): Promise<boolean> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await new Promise<string>((resolve) =>
        rl.question(`Approve action [${action.kind}] ${action.summary}? (y/N) `, resolve),
      );
      return /^y(es)?$/i.test(answer.trim());
    } finally {
      rl.close();
    }
  }
}
