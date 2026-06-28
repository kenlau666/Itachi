# Verification Loop

The thin loop that turns *human acceptance criteria* into a *machine-checkable
gradient*. Two primitives in `src/verify/`:

- `compileCases(criteria) → TestCase[]` — the **compiler**.
- `runGradient(cases, target) → Gradient` — the **altimeter**.

## Why this exists

The most expensive verification is **manual, terminal, human**: a person runs the
whole thing and eyeballs the result, every iteration. As clones get faster at
*doing*, that human check becomes the bottleneck — you sped up the work and left
the *checking* at human speed.

Two facts drive the design:

1. **You cannot control a task you cannot verify.** Control reduces to verifiability
   — the master variable the whole framework exists to drive toward zero cost.
2. **Terminal vs. progress verification are different things.**
   - A *terminal* check (is the final result correct?) protects **quality** but runs
     too late to stop wasted work — the tokens are already spent.
   - A *progress gradient* (is it getting closer, step by step?) protects **cost**:
     it lets you kill a stalled run early instead of burning the whole budget.

`runGradient` is that altimeter. `compileCases` is what makes a *cheap terminal
check* exist in the first place, by turning vague criteria into concrete cases.

## The compiler is the "pulse", not the "moat"

`compileCases` is deliberately **generic and un-personalized** — a plain prompt that
turns criteria into cases. A compiler trained on a specific person's judgment
history (so it interprets ambiguity the way *they* would) is the real moat, and it
is **deferred** (see [roadmap.md](roadmap.md)). Build the generic loop first; prove
it reclaims attention; only then invest in the personalized version.

## Two disciplines (or it's theater)

1. **Assertions come from the criteria, not the doer.** If the same agent both
   implements the feature and writes its own test, it writes a weak exam and passes
   it. The criteria fed to `compileCases` must be the human-authored spec.
2. **The human approves, not authors.** Compiled cases are meant to be *reviewed and
   approved* (or lightly edited), not blindly trusted. The whole win is that
   approving is cheaper than writing — that is the attention you reclaim. The
   measure of success is whether you *approve* the cases or end up *rewriting* them.

## Design notes

- `compileCases` never touches the `claude` CLI. It builds a `CloneSpec` (tool-less,
  schema-constrained) and runs it through `runClone`, honoring the invariant that
  `runner.ts` is the only CLI seam. The run function is injectable, so tests
  exercise it with zero tokens.
- It returns the cases **and** the raw `CloneResult` envelope — cost and failure are
  surfaced, never silently dropped (same contract as every clone).
- `runGradient` is pure: no CLI, no tokens, deterministic. A target that throws on a
  case scores as a failure rather than crashing the run — mirroring the pool's "one
  bad clone never rejects the whole pool".

## Using it

```ts
import { compileCases, runGradient } from "itachi";

// 1. Compile the human spec into checkable cases (review/approve the output).
const { cases, result } = await compileCases(acceptanceCriteria, { count: 12 });
if (result.status !== "ok") throw new Error(`compile failed: ${result.error}`);

// 2. Score the thing under test. passRate is the gradient — watch it climb.
const g = await runGradient(cases, (input) => myTarget(input));
console.log(`${g.passed}/${g.total} (${Math.round(g.passRate * 100)}%)`);
console.log(g.failures); // what to fix next
```

The target is anything that maps an input to an output string — a function, a parser,
an HTTP call. Isolate any non-deterministic step (e.g. an LLM classifier) behind its
own case set so the orchestration gradient stays clean.
