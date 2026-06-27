/**
 * ResultStore — the orchestrator-owned result map.
 *
 * This is the other half of the transport resolution. Clone outputs flow UP
 * into a store the orchestrator owns, keyed by each clone's declared key. The
 * "isolated MEMORY.md the orchestrator peeks into" model is gone; there is one
 * store, written once per clone, read by the merge step.
 */

import { writeFile } from "node:fs/promises";
import type { CloneResult } from "../core/result.ts";

export class ResultStore<T = unknown> {
  private map = new Map<string, CloneResult<T>>();

  set(key: string, result: CloneResult<T>): void {
    this.map.set(key, result);
  }

  get(key: string): CloneResult<T> | undefined {
    return this.map.get(key);
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  keys(): string[] {
    return [...this.map.keys()];
  }

  /** Every result, in insertion order. */
  all(): CloneResult<T>[] {
    return [...this.map.values()];
  }

  /** Only the successful results. */
  ok(): CloneResult<T>[] {
    return this.all().filter((r) => r.status === "ok");
  }

  /** Only the failed/degraded results. */
  failures(): CloneResult<T>[] {
    return this.all().filter((r) => r.status !== "ok");
  }

  /** The payloads of successful results, in insertion order. */
  payloads(): T[] {
    return this.ok().map((r) => r.payload as T);
  }

  toJSON(): Record<string, CloneResult<T>> {
    return Object.fromEntries(this.map);
  }

  /** Optionally persist the store to disk as JSON. */
  async persist(path: string): Promise<void> {
    await writeFile(path, JSON.stringify(this.toJSON(), null, 2), "utf8");
  }
}
