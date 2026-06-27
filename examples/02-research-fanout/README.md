# Example 02 — Research Fan-out (stub)

**Status:** documented, not yet implemented.

**Shape:** one `researcher` (sonnet) clone per question via the
`fanOutResearch` pattern → each returns `{question, answer, sources,
confidence}` → a `judge` (opus) clone synthesizes a single briefing that
reconciles and cross-references the findings.

**Sketch:**

```ts
import { runJob } from "../../src/core/orchestrator.ts";
import { fanOutResearch } from "../../src/patterns/fan-out-research.ts";

const { output } = await runJob({
  goal: {
    job: "market-scan",
    questions: [
      "Who are the top 3 competitors and their pricing?",
      "What are the main regulatory constraints in the EU?",
      "What is the realistic TAM and how is it estimated?",
    ],
    context: "We are building a B2B inventory SaaS.",
  },
  pattern: fanOutResearch,
  merge: /* spawn a judge clone over store.payloads() */,
});
```

To implement: copy `01`'s structure, swap the pattern, and write a merge that
asks the judge to produce a briefing.
