# Itachi

Claude-first "Shadow Clone" framework: spawn, scope, and merge parallel Claude Code subagents from one orchestrator.

## Knowledge Map

This file is the router — read the deep doc for your task, don't load all of them.

| Read when you are… | Doc |
|--------------------|-----|
| Working on the engine (orchestrator/scheduler/runner/store) | [docs/architecture.md](docs/architecture.md) |
| Touching `runner.ts` or the `claude` CLI | [docs/cli-mapping.md](docs/cli-mapping.md) |
| Asking "why is it built this way?" | [docs/design-decisions.md](docs/design-decisions.md) (ADR log) |
| Running a high-autonomy clone safely | [docs/safety.md](docs/safety.md) (isolation, approval gate, kill switch) |
| Adding a role / pattern / schema / example | [docs/extending.md](docs/extending.md) |
| Planning future work (e.g. non-Claude models) | [docs/roadmap.md](docs/roadmap.md) |
| Building/using the verification loop (criteria → cases → gradient) | [docs/verification.md](docs/verification.md) |
| Using the public API | [EXPORTS.md](EXPORTS.md) |

Knowledge-base conventions (how docs grow): [docs/README.md](docs/README.md).

## Commands

| Task | Command | Notes |
|------|---------|-------|
| Test | `npm test` | `node --test`; mocks spawn, spends no tokens (18 tests) |
| Typecheck | `npm run typecheck` | `tsc --noEmit`; needs dev deps `typescript` + `@types/node` |
| Example | `npm run example:filesum` | Real end-to-end; spends tokens (sets `ITACHI_E2E=1`) |

## Conventions

| Convention | Description |
|------------|-------------|
| Runtime | Node >=23 native type-stripping → no build step |
| Module system | TypeScript ESM; relative imports include the `.ts` extension |
| Type style | No enums/namespaces/parameter properties (native strip rejects them); use `as const` + union types |
| Dependencies | Zero runtime deps; prefer node built-ins (`node:child_process`, `node:fs/promises`) |
| Entry point | Callers talk only to the orchestrator (`runJob`) |
| Claude-only | This version routes to the `claude` CLI only |

## Code Map

| Directory | Purpose | Key Files |
|-----------|---------|-----------|
| `src/core/` | The engine: spec, result, runner, scheduler, orchestrator, depth guard, CloneRunner seam | `orchestrator.ts`, `runner.ts`, `scheduler.ts`, `runner-types.ts` |
| `src/runners/` | Execution backends behind the CloneRunner seam | `cli.ts`, `sandbox.ts` (worktree), `container.ts`, `vm.ts` |
| `src/safety/` | Capability containment: audit, policy, approval, broker, gate | `gate.ts`, `policy.ts`, `broker.ts`, `approval.ts`, `audit.ts` |
| `src/roles/` | Reusable clone profiles (model + tool scope + system prompt) | `role.ts`, `executor.ts`, `researcher.ts`, `writer.ts`, `judge.ts` |
| `src/patterns/` | Decomposition strategies (goal → `CloneSpec[]`) | `map-items.ts`, `fan-out-research.ts`, `split-by-section.ts` |
| `src/verify/` | Thin verification loop: criteria→cases compiler + gradient scorer | `cases.ts`, `gradient.ts` |
| `src/memory/` | Orchestrator-owned result store, key convention, shared schemas | `store.ts`, `keys.ts`, `schemas.ts` |
| `src/config/` | Framework defaults and model/role strategy | `defaults.ts`, `models.ts` |
| `examples/` | `01-parallel-file-summary` runs end-to-end; `02`/`03` are stubs | `01-parallel-file-summary/run.ts` |
| `test/` | Unit tests; all mock the spawn layer | `runner.test.ts`, `scheduler.test.ts`, `orchestrator.test.ts` |

## Entry Points

| Type | File | Description |
|------|------|-------------|
| Public surface | `src/index.ts` | Re-exports core, roles, patterns, memory, config |
| Orchestrator | `src/core/orchestrator.ts` | `runJob({ goal, pattern, merge })` — the only thing callers invoke |
| Example | `examples/01-parallel-file-summary/run.ts` | Haiku clones summarize files, opus judge merges |

## Flow

`runJob(goal) → pattern.decompose → CloneSpec[] → runPool (≤5 in flight) → runClone → claude -p subprocess → CloneResult → ResultStore → merge → JobOutcome`

## Key Files

| File | Why It Matters |
|------|----------------|
| `src/core/orchestrator.ts` | `runJob` — start here; decompose → schedule → store → merge, emits `JobReport` |
| `src/core/runner.ts` | The only file touching the `claude` CLI: `buildArgs`, spawn, timeout, `interpretOutput`, retry |
| `src/core/scheduler.ts` | `runPool` sliding-window limiter; `runWaves` opt-in barrier mode |
| `src/core/clone.ts` | `CloneSpec` — the declarative unit-of-work contract |
| `src/core/result.ts` | `CloneResult` envelope + `CloneStatus`; how failures are surfaced |
| `src/config/models.ts` | `ROLE_MODELS` cheap-vs-frontier assignment |
| `src/config/defaults.ts` | Concurrency, depth, timeout, budget, permission-mode caps |

## Invariants

| Rule | If Violated |
|------|-------------|
| Clone output flows up via process return value into the orchestrator-owned `ResultStore`; clones never read each other | Shared mutable state breaks isolation and reproducibility |
| Every clone yields a `CloneResult` envelope; failures land in `JobReport` | A silently dropped failure corrupts the merge step's view |
| `runner.ts` is the only file that touches the CLI | CLI specifics leak, blocking future non-Claude backends |
| Output keys declared before spawn (`assertUniqueKeys`) | Duplicate/improvised keys collide in the store |
| Depth limit 2 enforced by `assertCanSpawn` | Clones spawning clones causes runaway recursion |
| ≤5 clones in flight per orchestrator | Exceeds the substrate's concurrency ceiling |

## Design Decisions (summary)

The "why" in one line each — full ADRs in [docs/design-decisions.md](docs/design-decisions.md).

- **Substrate:** `claude` CLI headless (`claude -p`) — reuses Claude Code auth, no infra.
- **Transport:** clone output is its process return value, captured into the orchestrator-owned store; no shared `MEMORY.md`.
- **Failure:** every clone yields a `CloneResult` envelope; failures surface in the `JobReport`, never silently dropped.
- **Scheduling:** sliding window (`runPool`), not fixed waves; `runWaves` is opt-in barrier mode.
- **Model strategy:** Haiku execution / Sonnet research+writing / Opus judgment; overridable per clone.
- **Deferred:** non-Claude routing isolated behind `runner.ts` — see [docs/roadmap.md](docs/roadmap.md).

CLI ↔ data transformations (`buildArgs`, `interpretOutput`, `extractPayload`): [docs/cli-mapping.md](docs/cli-mapping.md).

## Code Standards

| Language | Standard |
|----------|----------|
| TypeScript | `~/.claude/standards/typescript.md` |

Public API surface: see `EXPORTS.md`
