# Design Decisions (ADR log)

Append-only. New decisions get a new ADR; never rewrite an old one — mark it
`Superseded by ADR-NNNN` instead. Dates are when the decision was made.

---

## ADR-0001 — Substrate: the `claude` CLI in headless mode
**Date:** 2026-06-27 · **Status:** Accepted

**Context.** Clones need to be real LLM agents. Options were the Claude Agent
SDK (API-key billing), a standalone service, or the `claude` CLI.

**Decision.** Spawn clones as `claude -p` subprocesses.

**Consequences.** Uses existing Claude Code auth (cheaper than the SDK for a
subscription user), no extra infra, and the CLI gives us `--json-schema`,
`--model`, `--tools`, and `--max-budget-usd` for free. The cost: clones are
Claude-only (see ADR-0006) and we depend on CLI flag stability.

**Alternatives rejected.** Agent SDK (reintroduces API-key cost); bespoke
runtime (more to build and maintain).

---

## ADR-0002 — Transport: process return value into an orchestrator-owned store
**Date:** 2026-06-27 · **Status:** Accepted

**Context.** The original brief described "each clone has an isolated MEMORY.md
the orchestrator peeks into." That is self-contradictory: if memory is isolated,
the orchestrator can't read it; if it can, it isn't isolated.

**Decision.** A clone's output is the **return value of its process** (the
`result` field of `--output-format json`, shaped by `--json-schema`). The runner
captures it and writes it into a single `ResultStore` the orchestrator owns,
keyed by the clone's declared `key`.

**Consequences.** Output flows strictly *up*; clones never read each other.
Isolation and merge stop fighting. The store is the one and only cross-clone
state. Fully reproducible.

**Alternatives rejected.** Shared mutable memory file (race conditions, breaks
isolation, non-reproducible).

---

## ADR-0003 — Failure semantics: explicit CloneResult envelope
**Date:** 2026-06-27 · **Status:** Accepted

**Context.** The brief was silent on hangs, crashes, and empty outputs — the #1
thing that bites parallel-agent systems.

**Decision.** Every clone yields a `CloneResult` with an explicit `status`
(`ok | failed | timeout | empty | invalid_schema | budget_exceeded`). A
missing/garbage result is a non-`ok` envelope, never a silently empty key. The
`JobReport` lists every clone's status and cost; the merge step sees all
failures and applies its own policy.

**Consequences.** No silent data loss in the merge. Costs and failures are
observable per clone. Retries are scoped to transient statuses only.

---

## ADR-0004 — Scheduling: sliding window, not fixed waves
**Date:** 2026-06-27 · **Status:** Accepted

**Context.** The brief modeled large jobs as sequential "waves" of ≤5 clones.
Fixed waves idle the fast clones while waiting on the slowest in a batch.

**Decision.** `runPool` keeps ≤`maxConcurrency` clones in flight and launches
the next the instant one finishes. `runWaves` remains as opt-in barrier mode for
the rare case where batch N needs all of batch N-1 first.

**Consequences.** Wall-clock ≈ the slowest single chain, not the sum of
slowest-per-wave. "Wave" survives only as an optional grouping concept.

---

## ADR-0005 — Model strategy: cheap execution, frontier judgment
**Date:** 2026-06-27 · **Status:** Accepted

**Context.** "Don't waste the power of Claude" — match model to task complexity.

**Decision.** `ROLE_MODELS`: executor→haiku, researcher/writer→sonnet,
judge→opus. The bulk fan-out runs cheap; the frontier model is reserved for
decomposition and merge (the high-leverage judgment). Overridable per clone.

**Consequences.** Cost scales with the cheap tier, not the frontier tier. The
expensive model is spent only where judgment actually matters.

---

## ADR-0006 — Non-Claude model routing: deferred
**Date:** 2026-06-27 · **Status:** Deferred (Claude-first for v0.1)

**Context.** Using cheaper non-Claude models (OpenAI/Gemini/Ollama) for grunt
work was discussed. But the `claude` CLI runs Claude models only (ADR-0001).

**Decision.** Ship v0.1 Claude-only. Defer non-Claude routing. Keep all CLI
specifics isolated in `runner.ts` so a future `CloneRunner` abstraction can add
backends without touching the orchestrator, scheduler, or store.

**Consequences.** Simpler now; a clear seam later. See [roadmap.md](roadmap.md)
for the three routing options (native HTTP runner, Anthropic-compatible proxy,
stay-on-Haiku) and their trade-offs.

---

## ADR-0007 — Safety: capability containment over behavioral trust
**Date:** 2026-06-27 · **Status:** Accepted — Phases 1–5 implemented; hardened after adversarial review (9 findings fixed)

**Context.** The intended use is a high-autonomy "self-clone" with broad access.
A capable open-ended agent cannot be *guaranteed* well-behaved by rules — so the
target is a **bounded, reversible worst case**, not a perfectly-behaved agent.

**Decision.** Bound what the clone *can* do, not what it *wants* to do, via three
pillars: least privilege, containment (worktree→container→VM isolation), and
reversibility + human-gated one-way doors. Clones **propose** effects as
structured `ActionRequest`s; a gated orchestrator + credential broker **commits**
them. Everything fails closed. Full model: [safety.md](safety.md).

**Consequences.** All of it slots into the existing `runFn` seam and
propose-then-merge flow — orchestrator/scheduler/store keep their shape. The
clone never holds a usable secret or the trigger for an irreversible action.

**Alternatives rejected.** "Full access + monitoring" (no blast-radius bound);
behavioral guardrails alone (unsolved; one failure is catastrophic).
