/**
 * Audit — append-only event log. An interface with a local default now and a
 * cloud sink later (object storage / log service), per the local→cloud plan.
 */

import { appendFile } from "node:fs/promises";

export interface AuditEvent {
  ts: string;
  type: "spawn" | "result" | "action_request" | "action_decision" | "kill";
  cloneKey?: string;
  data: Record<string, unknown>;
}

export interface AuditSink {
  record(event: AuditEvent): void | Promise<void>;
}

/** ISO timestamp. Lives here so callers don't sprinkle `new Date()` everywhere. */
export function nowIso(): string {
  return new Date().toISOString();
}

export class NullAuditSink implements AuditSink {
  record(): void {}
}

/** In-memory sink for tests and inspection. */
export class MemoryAuditSink implements AuditSink {
  readonly events: AuditEvent[] = [];
  record(event: AuditEvent): void {
    this.events.push(event);
  }
}

/** Local append-only JSONL file. Swap for a durable cloud sink in production. */
export class JsonlAuditSink implements AuditSink {
  private path: string;
  constructor(path: string) {
    this.path = path;
  }
  async record(event: AuditEvent): Promise<void> {
    await appendFile(this.path, JSON.stringify(event) + "\n", "utf8");
  }
}
