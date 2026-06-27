# Roadmap / Deferred Directions

Things considered and intentionally parked. Captured so context isn't lost.

## Non-Claude model routing (deferred — see ADR-0006)

**Goal.** Run cheaper non-Claude models (OpenAI mini-tier, Gemini Flash,
DeepSeek, local Ollama) for tool-less grunt work, keeping Claude for anything
needing the tool harness and Opus for judgment.

**Constraint.** The `claude` CLI runs Claude models only. So this is not a
`--model` change — it changes *how a clone executes*.

**The seam.** All CLI specifics live in `src/core/runner.ts`, and the scheduler
already takes an injected `runFn`. Introduce a `CloneRunner` interface; keep the
existing CLI runner; add others. `CloneSpec` would gain a `runner`/`provider`
selector. The orchestrator, scheduler, and store stay untouched.

**Three routing options (with trade-offs):**

| Option | How | Pros | Cons |
|--------|-----|------|------|
| **A. Native HTTP runner** (favored) | A second runner calling an OpenAI-compatible endpoint (covers OpenAI, Gemini compat, DeepSeek, OpenRouter, local Ollama) | No proxy process; clean separation; Ollama is free/local | Those clones lack the Claude Code tool harness → best for tool-less text work; reintroduces provider API keys |
| **B. Anthropic-compatible proxy** | Spawn the CLI but point cheap clones at a LiteLLM-style proxy via `ANTHROPIC_BASE_URL` | Tiny code change; clones keep the tool harness | Must run/maintain a proxy; non-Claude models handle CLI conventions worse |
| **C. Stay on Haiku** | No new providers | Simplest; no keys | Still Claude (doesn't meet the non-Claude goal) |

**Natural division if A lands.** Cheap HTTP clones do text transforms
(summarize/classify/extract/rewrite) → Claude CLI clones do anything needing
file/web tools → Opus judges.

**Open questions.** Structured output: non-Claude backends need client-side
JSON-Schema validation (the CLI does this for us today). Tool use: out of scope
for the first HTTP runner — keep those clones tool-less.

## Other parked ideas

- **Background-agent mode** (`claude --bg` / `claude agents`) for fire-and-forget
  clones — current runner is synchronous spawn.
- **Resumable jobs** beyond the optional `ResultStore.persist()` JSON dump.
- **Decomposition validation** — an automated check that a pattern's units are
  truly independent (no overlapping file writes) before spawning.
