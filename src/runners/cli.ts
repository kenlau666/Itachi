/**
 * CliRunner — the default runner. Wraps `runClone` (the `claude` CLI) and emits
 * spawn/result audit events. Records a non-sensitive summary only: model, tool
 * scope, dirs, isolation, and prompt length — never the prompt body or secrets.
 */

import { type RunnerOptions, runClone } from "../core/runner.ts";
import type { CloneRunner, RunContext } from "../core/runner-types.ts";
import type { CloneSpec } from "../core/clone.ts";
import type { CloneResult } from "../core/result.ts";
import { nowIso } from "../safety/audit.ts";

export class CliRunner implements CloneRunner {
  private opts: RunnerOptions;
  constructor(opts: RunnerOptions = {}) {
    this.opts = opts;
  }

  async run(spec: CloneSpec, _index: number, ctx: RunContext = {}): Promise<CloneResult> {
    ctx.audit?.record({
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

    const result = await runClone(spec, { ...this.opts, signal: ctx.signal });

    ctx.audit?.record({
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
