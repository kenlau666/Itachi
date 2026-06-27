# Architecture

Itachi spawns parallel Claude Code subagents ("clones") and merges their
outputs. One orchestrator holds all state; clones are stateless `claude -p`
subprocesses. This doc covers the engine internals. For *why* it is shaped this
way, see [design-decisions.md](design-decisions.md).

## The lifecycle

```
runJob(goal)
  │
  ├─ assertCanSpawn()                  depth.ts   — refuse if ITACHI_DEPTH >= 2
  ├─ pattern.decompose(goal)           patterns/  — goal → CloneSpec[]
  ├─ assertUniqueKeys(specs)           clone.ts   — keys must be unique
  ├─ schedule(specs, runFn)            scheduler.ts
  │     └─ for each spec: runClone     runner.ts  — spawn `claude -p`, parse, retry
  │           └─ CloneResult envelope  result.ts
  ├─ ResultStore.set(key, result)      memory/store.ts — orchestrator-owned
  ├─ buildReport(results)              orchestrator.ts — JobReport (status + cost)
  └─ merge(store, report)              caller-supplied → JobOutcome
```

Everything funnels through `runJob` in `src/core/orchestrator.ts`. Callers never
touch the runner or scheduler directly.

## Module responsibilities

| Module | Owns | Does NOT |
|--------|------|----------|
| `core/orchestrator.ts` | Job lifecycle, report building, the public `runJob` | Know how a clone is executed |
| `core/scheduler.ts` | Concurrency control (`runPool`, `runWaves`) | Know what a clone *is* — takes a `runFn` |
| `core/runner.ts` | The `claude` CLI: argv, spawn, timeout, parse, retry | Know about jobs, patterns, or merging |
| `core/clone.ts` | The `CloneSpec` shape + key uniqueness | Execution |
| `core/result.ts` | The `CloneResult` envelope + status taxonomy | — |
| `core/depth.ts` | Depth-limit enforcement via `ITACHI_DEPTH` env | — |
| `memory/store.ts` | The orchestrator-owned result map | Spawning |
| `roles/*` | Model + tool scope + system prompt per profile | Decomposition |
| `patterns/*` | Turning a goal into `CloneSpec[]` | Execution or merge |

The clean seam is **scheduler ↔ runner**: the scheduler calls an injected
`runFn`, defaulting to `runClone`. Tests pass a stub `runFn` (no CLI, no
tokens); a future non-Claude backend swaps `runFn` without touching the
scheduler or orchestrator. See [roadmap.md](roadmap.md).

## Scheduler internals (`runPool`)

Sliding-window limiter, not fixed waves:

- Keeps up to `maxConcurrency` (default 5) clones in flight.
- The instant one finishes, the next queued clone launches — fast clones are
  never blocked waiting on a slow sibling in a batch.
- Results are returned in **input order** regardless of completion order.
- A `runFn` that throws is caught and wrapped as a `failed` envelope, so one
  bad clone never rejects the whole pool.
- `runWaves` is the opt-in barrier variant for when batch N genuinely needs all
  of batch N-1 first.

## Runner internals (`runClone`)

1. `buildArgs(spec)` → the `claude` argv (see [cli-mapping.md](cli-mapping.md)).
2. `spawn` the process with `ITACHI_DEPTH` incremented in its env; capture
   stdout/stderr; a timer `SIGKILL`s it at `timeoutMs`.
3. `interpretOutput` maps the outcome to a `CloneResult`:
   - timed out → `timeout`; spawn error → `failed`; unparseable stdout → `failed`
   - `is_error`/non-`success` subtype → `failed` or `budget_exceeded`
   - empty result → `empty`; schema requested but non-object → `invalid_schema`
   - otherwise → `ok` with the parsed `payload`
4. Retry transient statuses (`failed`, `timeout`) up to `maxAttempts` (default 2).

## State & isolation

The **only** cross-clone state is the orchestrator's `ResultStore`, keyed by
each clone's declared `key`. Clones write nothing the orchestrator doesn't
explicitly read back from their process output. There is no shared `MEMORY.md`.
This is what makes clones safely parallel and reproducible.
