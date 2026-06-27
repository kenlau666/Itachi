/**
 * Runner — the ONLY place that touches the `claude` CLI.
 *
 * Maps a CloneSpec to argv, spawns `claude -p`, enforces a timeout, parses the
 * JSON result, and wraps everything in a CloneResult envelope. This is the
 * "transport" resolution: a clone's output is the return value of its process
 * (the `result` field of `--output-format json`, shaped by `--json-schema`),
 * captured here and handed up to the orchestrator. Clones never read each
 * other's memory.
 */

import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { defaults } from "../config/defaults.ts";
import { childDepthEnv } from "./depth.ts";
import type { CloneSpec } from "./clone.ts";
import { type CloneResult, type CloneMeta, type CloneStatus, failedResult } from "./result.ts";

/** Rewrites the (command, args) pair just before spawn — e.g. to wrap the
 *  `claude` invocation in `docker run …`. Identity by default. */
export type CommandWrapper = (cli: string, args: string[]) => [string, string[]];

export interface RunnerOptions {
  cliPath?: string;
  /** Build argv but do not spawn; result carries `argv` for inspection. */
  dryRun?: boolean;
  /** Override the spawn function (tests inject a fake). */
  spawnImpl?: typeof spawn;
  /** Override the permission mode for this run. */
  permissionMode?: string;
  /** Working directory for the spawned process (sandbox sets this). */
  cwd?: string;
  /** Kill switch — aborting SIGKILLs the in-flight clone process (group). */
  signal?: AbortSignal;
  /** Wrap the spawn command (e.g. run the clone inside a container). */
  commandWrapper?: CommandWrapper;
  /** Extra teardown on timeout/abort — e.g. `docker kill <name>` for a
   *  container, since SIGKILLing the `docker` client does not stop the
   *  daemon-run container. Invoked alongside the process-group kill. */
  onKill?: () => void;
}

interface SpawnOutcome {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  spawnError: Error | null;
}

/** Map a CloneSpec to the exact `claude` argv. Pure and unit-testable. */
export function buildArgs(spec: CloneSpec, opts: RunnerOptions = {}): string[] {
  const args: string[] = [
    "-p",
    spec.prompt,
    "--output-format",
    "json",
    "--model",
    spec.model,
    "--permission-mode",
    opts.permissionMode ?? defaults.permissionMode,
    "--no-session-persistence",
  ];

  if (spec.systemPrompt) {
    args.push("--append-system-prompt", spec.systemPrompt);
  }
  if (spec.outputSchema) {
    args.push("--json-schema", JSON.stringify(spec.outputSchema));
  }

  // Tool scope: `--tools` defines the available built-in set. Empty => none.
  const tools = spec.tools ?? [];
  args.push("--tools", tools.join(","));

  if (spec.addDirs && spec.addDirs.length > 0) {
    args.push("--add-dir", ...spec.addDirs);
  }

  const budget = spec.maxBudgetUsd ?? defaults.maxBudgetUsd;
  if (budget && budget > 0) {
    args.push("--max-budget-usd", String(budget));
  }

  return args;
}

/** Spawn one clone process and collect its outcome. Never rejects. */
function spawnClone(spec: CloneSpec, opts: RunnerOptions): Promise<SpawnOutcome> {
  const cli = opts.cliPath ?? defaults.cliPath;
  const built = buildArgs(spec, opts);
  const [cmd, args] = opts.commandWrapper ? opts.commandWrapper(cli, built) : [cli, built];
  const spawnFn = opts.spawnImpl ?? spawn;
  const timeoutMs = spec.timeoutMs ?? defaults.timeoutMs;

  return new Promise<SpawnOutcome>((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child: ChildProcess = spawnFn(cmd, args, {
      env: { ...process.env, ...childDepthEnv() },
      stdio: ["ignore", "pipe", "pipe"],
      cwd: opts.cwd,
      // Own process group so we can SIGKILL the clone AND its descendant tool
      // subprocesses (and the docker client), not just the immediate child.
      detached: true,
    });

    const kill = () => {
      // Container teardown first (docker kill <name>): SIGKILLing the docker
      // client below does not stop the daemon-managed container.
      try {
        opts.onKill?.();
      } catch {
        /* best effort */
      }
      try {
        if (typeof child.pid === "number") process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          /* process already gone */
        }
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, timeoutMs);

    // Kill switch: abort SIGKILLs the process.
    const onAbort = () => kill();
    if (opts.signal) {
      if (opts.signal.aborted) kill();
      else opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    const finish = (outcome: SpawnOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolve(outcome);
    };

    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      finish({ stdout, stderr, code: null, timedOut, spawnError: err });
    });
    child.on("close", (code) => {
      finish({ stdout, stderr, code, timedOut, spawnError: null });
    });
  });
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function classifyCliError(subtype?: string): CloneStatus {
  if (subtype && subtype.includes("budget")) return "budget_exceeded";
  return "failed";
}

/** Coerce the CLI's `result` field into a structured payload. */
function extractPayload<T>(result: unknown): T | null {
  if (result === null || result === undefined) return null;
  if (typeof result === "object") return result as T;
  if (typeof result === "string") {
    const s = result.trim();
    if (!s) return null;
    try {
      return JSON.parse(s) as T;
    } catch {
      return result as T; // plain text output (no schema requested)
    }
  }
  return result as T;
}

/**
 * Interpret a raw spawn outcome into a CloneResult. Exported so it can be unit
 * tested directly without spawning a real process.
 */
export function interpretOutput<T = unknown>(
  spec: CloneSpec,
  outcome: SpawnOutcome,
  attempt: number,
  fallbackDurationMs: number,
): CloneResult<T> {
  const minimalMeta = (): CloneMeta => ({
    model: spec.model,
    costUsd: 0,
    durationMs: fallbackDurationMs,
    numTurns: 0,
    sessionId: null,
    attempts: attempt,
  });

  if (outcome.timedOut) {
    const ms = spec.timeoutMs ?? defaults.timeoutMs;
    return env("timeout", null, `clone exceeded timeout (${ms}ms)`, minimalMeta());
  }
  if (outcome.spawnError) {
    return env("failed", null, `spawn error: ${outcome.spawnError.message}`, minimalMeta());
  }

  let parsed: Record<string, unknown> | null = null;
  if (outcome.stdout.trim()) {
    try {
      parsed = JSON.parse(outcome.stdout) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }
  if (!parsed) {
    const detail = outcome.stderr.trim() || `exit code ${outcome.code}`;
    return env("failed", null, `no parseable CLI output: ${detail}`, minimalMeta());
  }

  const meta: CloneMeta = {
    model: spec.model,
    costUsd: num(parsed.total_cost_usd),
    durationMs: num(parsed.duration_ms) || fallbackDurationMs,
    numTurns: num(parsed.num_turns),
    sessionId: typeof parsed.session_id === "string" ? parsed.session_id : null,
    attempts: attempt,
  };

  const subtype = typeof parsed.subtype === "string" ? parsed.subtype : undefined;
  if (parsed.is_error === true || (subtype && subtype !== "success")) {
    const detail = subtype ?? String(parsed.result ?? "clone reported error");
    return env(classifyCliError(subtype), null, detail, meta);
  }

  const payload = extractPayload<T>(parsed.result);
  if (payload === null || (typeof payload === "string" && payload.trim() === "")) {
    return env("empty", null, "clone returned empty result", meta);
  }
  if (spec.outputSchema && typeof payload !== "object") {
    return env("invalid_schema", null, "expected structured object output", meta);
  }
  return env("ok", payload, null, meta);

  function env(
    status: CloneStatus,
    payloadValue: T | null,
    error: string | null,
    metaValue: CloneMeta,
  ): CloneResult<T> {
    return { key: spec.key, role: spec.role, status, payload: payloadValue, error, meta: metaValue };
  }
}

function isTransient(status: CloneStatus): boolean {
  return status === "failed" || status === "timeout";
}

async function runOnce<T>(
  spec: CloneSpec,
  opts: RunnerOptions,
  attempt: number,
): Promise<CloneResult<T>> {
  const startedAt = Date.now();
  const outcome = await spawnClone(spec, opts);
  return interpretOutput<T>(spec, outcome, attempt, Date.now() - startedAt);
}

/**
 * Run a single clone end-to-end, with retry on transient failures.
 * In dry-run mode, returns an `ok` envelope carrying the would-be argv.
 */
export async function runClone<T = unknown>(
  spec: CloneSpec,
  opts: RunnerOptions = {},
): Promise<CloneResult<T>> {
  if (opts.dryRun) {
    return {
      key: spec.key,
      role: spec.role,
      status: "ok",
      payload: null,
      error: null,
      meta: { model: spec.model, costUsd: 0, durationMs: 0, numTurns: 0, sessionId: null, attempts: 0 },
      argv: buildArgs(spec, opts),
    };
  }

  const maxAttempts = Math.max(1, spec.maxAttempts ?? defaults.maxAttempts);
  let last: CloneResult<T> | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Don't spawn (or re-spawn) once the kill switch has fired.
    if (opts.signal?.aborted) {
      return (
        last ?? failedResult<T>(spec.key, spec.role, spec.model, "failed", "aborted before attempt", attempt)
      );
    }
    const res = await runOnce<T>(spec, opts, attempt);
    if (res.status === "ok" || !isTransient(res.status)) return res;
    // A transient failure that coincides with an abort must not be retried.
    if (opts.signal?.aborted) return res;
    last = res;
  }
  return last as CloneResult<T>;
}
