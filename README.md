# Itachi 🌀

**Shadow Clone Framework** — spawn, scope, and merge parallel Claude Code
subagents. One orchestrator takes a goal, decomposes it into independent units,
spawns one clone per unit (cheap models for grunt work, frontier models for
judgment), runs them under a concurrency cap, then merges their outputs. Like
Shadow Clone Jutsu.

> Status: v0.1 — core, roles, patterns, memory, config, and one runnable
> example. Built on the `claude` CLI; no API keys, no build step, zero runtime
> deps.

## How it actually works

Clones are **real Claude Code subagents**, each one a headless `claude -p`
process. This is cheaper than the Agent SDK (it uses your existing Claude Code
auth) and needs no extra infrastructure. The framework is a thin, typed
orchestration layer over the CLI:

| Itachi concept | `claude` CLI mechanism |
| --- | --- |
| Clone output contract | `--json-schema` + `--output-format json` (the CLI enforces the shape) |
| Cheap vs. frontier model | `--model haiku \| sonnet \| opus` |
| Role (prompt + tool scope) | `--append-system-prompt`, `--tools`, `--add-dir` |
| Cost / failure bounds | `--max-budget-usd`, process kill on timeout |
| Non-blocking spawn | `child_process.spawn`, N in flight |

## Two design decisions worth knowing

The original brief had two soft spots; the implementation resolves both.

1. **Transport.** "Each clone has an isolated MEMORY.md the orchestrator peeks
   into" is self-contradictory — isolation and merge can't both be true. Here, a
   clone's output is the **return value of its process**, captured by the runner
   and written into a single [`ResultStore`](src/memory/store.ts) the
   orchestrator owns. Output flows *up*; clones never read each other.

2. **Failure semantics.** Every clone yields a
   [`CloneResult`](src/core/result.ts) envelope with an explicit `status`
   (`ok | failed | timeout | empty | invalid_schema | budget_exceeded`). A clone
   that crashes or returns nothing is a non-`ok` envelope surfaced in the job
   report — **never a silently empty key**. The merge step sees every failure.

And one performance decision: the [scheduler](src/core/scheduler.ts) is a
**sliding-window** limiter (keep ≤5 in flight, launch the next the instant one
finishes), not fixed waves — fixed waves idle fast clones waiting on the
slowest in their batch. `runWaves` is available as opt-in barrier mode.

## Quickstart

```ts
import { runJob, mapItems, executor, judge, cloneFromRole, runClone } from "itachi";

const { output, report } = await runJob({
  goal: {
    job: "summaries",
    items: ["a.md", "b.md", "c.md"],
    role: executor,                                    // haiku — cheap grunt work
    promptFor: (f) => `Summarize ${f}.`,
    cloneOverrides: { addDirs: ["./docs"] },
  },
  pattern: mapItems,                                   // one clone per item
  maxConcurrency: 5,
  merge: async (store) => {                            // opus — the one judgment call
    const judgeClone = cloneFromRole(judge, {
      key: "summaries/judge/0",
      prompt: `Rank these:\n${JSON.stringify(store.payloads())}`,
    });
    return (await runClone(judgeClone)).payload;
  },
});

console.log(report.ok, "ok /", report.total, "—", `$${report.totalCostUsd.toFixed(4)}`);
```

You only ever talk to the orchestrator (`runJob`). See a complete runnable
version in [`examples/01-parallel-file-summary`](examples/01-parallel-file-summary).

## Layout

```
src/
  core/      Clone spec, CloneResult envelope, runner (CLI), scheduler, orchestrator, depth guard
  roles/     executor (haiku) · researcher (sonnet) · writer (sonnet) · judge (opus)
  patterns/  map-items · fan-out-research · split-by-section  (goal -> Clone[])
  memory/    ResultStore, key conventions, shared output schemas
  config/    concurrency/depth/timeout/budget defaults, model assignments
examples/    end-to-end deployments (01 is runnable; 02/03 are documented stubs)
test/        unit tests (mock the spawn layer — no tokens spent)
```

## Model strategy ("don't waste the power of Claude")

Defaults in [`src/config/models.ts`](src/config/models.ts): `executor → haiku`,
`researcher/writer → sonnet`, `judge → opus`. Cheap models do the bulk of the
fan-out; the frontier model is reserved for the decompose and merge — the
high-leverage judgment. Every assignment is overridable per clone.

## Running

```bash
npm test                 # unit tests (no CLI, no tokens)
npm run example:filesum  # real end-to-end (spends tokens)
```

For editor typechecking: `npm i -D typescript @types/node` then `npm run
typecheck`. Runtime needs neither — Node ≥23 runs the TypeScript directly.

## Constraints (inherited from the substrate)

- Max ~5 clones in flight per orchestrator — large jobs stream through the window.
- Depth limit 2: clones cannot spawn clones (enforced via `ITACHI_DEPTH`).
- Tool scope is fixed at spawn time; a clone cannot acquire new tools.
- Output keys are declared before spawn, never improvised.

## Security note

Clones default to `--permission-mode bypassPermissions` because they run
headlessly (no TTY to answer a prompt) and are already constrained by their
`tools`/`addDirs` scope — that scope is the real boundary. Only run clones in
directories you trust, and keep each role's tool list minimal. Switch the
default in [`src/config/defaults.ts`](src/config/defaults.ts) if you want a
stricter mode.
