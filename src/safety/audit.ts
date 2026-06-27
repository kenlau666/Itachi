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

/** Local append-only JSONL file. Swap for a durable cloud sink in production.
 *  Created mode 0o600 — the log holds host paths and action summaries, so it
 *  must not be world-readable on a shared host. */
export class JsonlAuditSink implements AuditSink {
  private path: string;
  constructor(path: string) {
    this.path = path;
  }
  async record(event: AuditEvent): Promise<void> {
    await appendFile(this.path, JSON.stringify(event) + "\n", { encoding: "utf8", mode: 0o600 });
  }
}

/** Record an event without ever letting a sink failure propagate. Audit writes
 *  are best-effort observability, never a control that can break the flow. */
export async function safeRecord(sink: AuditSink | undefined, event: AuditEvent): Promise<void> {
  try {
    await sink?.record(event);
  } catch {
    /* swallow — audit failure must not crash the orchestrator or fail a clone */
  }
}
