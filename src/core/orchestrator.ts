/**
 * Orchestrator — the single entry point and the only thing that holds state.
 *
 * Lifecycle: decompose (via a pattern) -> schedule (sliding window) -> store
 * each result under its key -> merge. It tracks cost and every clone's status,
 * and surfaces failures in a JobReport rather than letting them vanish.
 */

import { assertCanSpawn } from "./depth.ts";
import { type CloneSpec, type IsolationLevel, assertUniqueKeys } from "./clone.ts";
import type { CloneResult, CloneStatus } from "./result.ts";
import type { RunnerOptions } from "./runner.ts";
import type { CloneRunner } from "./runner-types.ts";
import { type PoolOptions, type RunFn, runPool, runWaves } from "./scheduler.ts";
import { ResultStore } from "../memory/store.ts";
import { defaults } from "../config/defaults.ts";
import { CliRunner } from "../runners/cli.ts";
import { SandboxRunner } from "../runners/sandbox.ts";
import type { ContainerConfig } from "../runners/container.ts";
import type { VmProvider } from "../runners/vm.ts";
import { type SafetyConfig, type ActionOutcome, processActions } from "../safety/gate.ts";

export interface DecomposeContext {
  maxConcurrency: number;
}

export interface Pattern<G = unknown> {
  name: string;
  decompose: (goal: G, ctx: DecomposeContext) => CloneSpec[] | Promise<CloneSpec[]>;
}

export interface CloneReportEntry {
  key: string;
  role: string;
  model: string;
  status: CloneStatus;
  costUsd: number;
  durationMs: number;
  attempts: number;
  error: string | null;
}

export interface JobReport {
  pattern: string;
  total: number;
  ok: number;
  failed: number;
  byStatus: Record<string, number>;
  totalCostUsd: number;
  totalDurationMs: number;
  clones: CloneReportEntry[];
  /** Proposed actions and how the gate dispositioned them. Empty unless clones
   *  return `actions` in their payload. */
  actions: ActionOutcome[];
}

export type MergeFn<T, O> = (store: ResultStore<T>, report: JobReport) => O | Promise<O>;

export interface RunJobOptions<G, T, O> {
  goal: G;
  pattern: Pattern<G>;
  merge: MergeFn<T, O>;
  maxConcurrency?: number;
  runner?: RunnerOptions;
  /** Isolation for all clones in this job (per-spec `isolation` overrides). */
  isolation?: IsolationLevel;
  /** Git repo root for worktree isolation (defaults to process.cwd()). */
  repoRoot?: string;
  /** Container isolation config (used when isolation resolves to "container"). */
  container?: ContainerConfig;
  /** VM/cloud sandbox provider (used when isolation resolves to "vm"). */
  vm?: VmProvider;
  /** Safety layer: action policy, approval channel, broker, audit, kill switch. */
  safety?: SafetyConfig;
  /** Inject a fully custom runner (advanced; overrides the default CLI+sandbox). */
  runnerImpl?: CloneRunner;
  /** Use barrier-style waves instead of the default sliding window. */
  strictWaves?: boolean;
  /** Override how a clone is run (tests inject a stub; bypasses runnerImpl). */
  runFn?: RunFn<T>;
  onStart?: PoolOptions["onStart"];
  onResult?: PoolOptions["onResult"];
}

export interface JobOutcome<T, O> {
  output: O;
  report: JobReport;
  store: ResultStore<T>;
}

function buildReport<T>(pattern: string, results: CloneResult<T>[]): JobReport {
  const byStatus: Record<string, number> = {};
  let totalCostUsd = 0;
  let totalDurationMs = 0;
  const clones: CloneReportEntry[] = results.map((r) => {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    totalCostUsd += r.meta.costUsd;
    totalDurationMs += r.meta.durationMs;
    return {
      key: r.key,
      role: r.role,
      model: r.meta.model,
      status: r.status,
      costUsd: r.meta.costUsd,
      durationMs: r.meta.durationMs,
      attempts: r.meta.attempts,
      error: r.error,
    };
  });
  return {
    pattern,
    total: results.length,
    ok: byStatus.ok ?? 0,
    failed: results.length - (byStatus.ok ?? 0),
    byStatus,
    totalCostUsd,
    totalDurationMs,
    clones,
    actions: [],
  };
}

/** Run a full job: decompose -> schedule -> store -> merge. */
export async function runJob<G, T = unknown, O = unknown>(
  opts: RunJobOptions<G, T, O>,
): Promise<JobOutcome<T, O>> {
  assertCanSpawn();

  const cap = opts.maxConcurrency ?? defaults.maxConcurrency;
  const specs = await opts.pattern.decompose(opts.goal, { maxConcurrency: cap });
  assertUniqueKeys(specs);

  // Default runner: the CLI, wrapped in the sandbox (passthrough when isolation
  // resolves to "inherit"). Injectable for tests and advanced backends.
  const runner: CloneRunner =
    opts.runnerImpl ??
    new SandboxRunner({
      inner: new CliRunner(opts.runner),
      defaultLevel: opts.isolation ?? defaults.isolation,
      repoRoot: opts.repoRoot,
      runnerOptions: opts.runner,
      container: opts.container,
      vm: opts.vm,
    });
  const runFn: RunFn<T> =
    opts.runFn ??
    ((spec, index) =>
      runner.run(spec, index, {
        signal: opts.safety?.signal,
        audit: opts.safety?.audit,
      }) as Promise<CloneResult<T>>);

  const schedule = opts.strictWaves ? runWaves : runPool;
  const results = await schedule<T>(specs, runFn, {
    maxConcurrency: cap,
    onStart: opts.onStart,
    onResult: opts.onResult,
  });

  const store = new ResultStore<T>();
  for (const r of results) store.set(r.key, r);

  const report = buildReport(opts.pattern.name, results);
  // Gate any proposed actions before merge so the merge step sees the outcomes.
  report.actions = await processActions(results, opts.safety ?? {});
  const output = await opts.merge(store, report);
  return { output, report, store };
}
