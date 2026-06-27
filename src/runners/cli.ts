/**
 * CliRunner — the default runner. Wraps `runClone` (the `claude` CLI) and emits
 * spawn/result audit events. Records a non-sensitive summary only: model, tool
 * scope, dirs, isolation, and prompt length — never the prompt body or secrets.
 */

import { type RunnerOptions, runClone } from "../core/runner.ts";
import type { CloneRunner, RunContext } from "../core/runner-types.ts";
import type { CloneSpec } from "../core/clone.ts";
import type { CloneResult } from "../core/result.ts";
import { nowIso, safeRecord } from "../safety/audit.ts";

export class CliRunner implements CloneRunner {
  private opts: RunnerOptions;
  constructor(opts: RunnerOptions = {}) {
    this.opts = opts;
  }

  async run(spec: CloneSpec, _index: number, ctx: RunContext = {}): Promise<CloneResult> {
    // safeRecord: an audit-write failure must never crash the orchestrator or
    // fail an otherwise-good clone (the audit log is not the safety control).
    await safeRecord(ctx.audit, {
      ts: nowIso(),
      type: "spawn",
      cloneKey: spec.key,
      data: {
        model: spec.model,
        tools: spec.tools ?? [],
        addDirs: spec.addDirs ?? [],
        isolation: spec.isolation ?? "inherit",
        promptChars: spec.prompt.length,
      },
    });

    const result = await runClone(spec, {
      ...this.opts,
      signal: ctx.signal,
      cwd: ctx.cwd ?? this.opts.cwd,
    });

    await safeRecord(ctx.audit, {
      ts: nowIso(),
      type: "result",
      cloneKey: spec.key,
      data: {
        status: result.status,
        costUsd: result.meta.costUsd,
        durationMs: result.meta.durationMs,
        attempts: result.meta.attempts,
      },
    });

    return result;
  }
}
