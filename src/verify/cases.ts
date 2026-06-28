/**
 * The criteria→cases compiler — the first of the judgment corpus's three jobs
 * (act / verify / COMPILE). Given human acceptance criteria, it emits concrete,
 * machine-checkable test cases.
 *
 * Generic and un-personalized BY DESIGN: this is the "pulse", not the moat. A
 * compiler trained on a specific person's judgment is deferred (see roadmap).
 *
 * It does NOT touch the `claude` CLI — it builds a CloneSpec and runs it through
 * `runClone`, honoring the invariant that runner.ts is the only CLI seam. The run
 * function is injectable so tests exercise the compiler with zero tokens.
 */

import type { CloneSpec } from "../core/clone.ts";
import type { CloneResult } from "../core/result.ts";
import { runClone, type RunnerOptions } from "../core/runner.ts";
import type { ModelAlias } from "../config/models.ts";

/** One machine-checkable test case: feed `input` to the target, expect `expected`. */
export interface TestCase {
  /** Exact input handed to the target. */
  input: string;
  /** Exact output/label the target should produce. */
  expected: string;
  /** Why the compiler emitted this case — for human review/approval. */
  rationale?: string;
}

/** JSON Schema the compiler clone must satisfy (enforced by the CLI). */
export const casesSchema = {
  type: "object",
  properties: {
    cases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          input: { type: "string" },
          expected: { type: "string" },
          rationale: { type: "string" },
        },
        required: ["input", "expected"],
        additionalProperties: false,
      },
    },
  },
  required: ["cases"],
  additionalProperties: false,
} as const;

interface CasesPayload {
  cases: TestCase[];
}

export interface CompileOptions {
  /** Model for the compiler. Criteria→cases is judgment work; defaults to sonnet. */
  model?: ModelAlias;
  /** Rough number of cases to aim for. */
  count?: number;
  /** Optional seed examples to anchor the format. */
  examples?: TestCase[];
  /** Inject the run function (tests pass a fake → no tokens). Defaults to runClone. */
  run?: (spec: CloneSpec) => Promise<CloneResult<CasesPayload>>;
  /** Options forwarded to the default runClone (cwd, signal, dryRun, …). */
  runnerOptions?: RunnerOptions;
  /** Override the compiler clone key (for store/audit). */
  key?: string;
}

/**
 * The compiler's result: the cases PLUS the raw envelope. Cost and failure are
 * surfaced, never silently dropped — same contract as every clone.
 */
export interface CompileOutcome {
  cases: TestCase[];
  result: CloneResult<CasesPayload>;
}

const COMPILER_SYSTEM =
  "You are a test-case compiler. You turn human acceptance criteria into concrete, " +
  "machine-checkable test cases that together verify the criteria. You favour the " +
  "cases most likely to catch a WRONG implementation — boundaries, negatives, and " +
  "tricky inputs — not just the happy path.";

function buildPrompt(criteria: string, count: number, examples?: TestCase[]): string {
  const lines = [
    `Produce about ${count} test cases that verify the following acceptance criteria.`,
    "Each case has `input` (the exact input to feed the target), `expected` (the exact",
    "expected output/label) and a short `rationale`. Cover the criteria exhaustively.",
    "Return ONLY the JSON object matching the schema.",
    "",
    "ACCEPTANCE CRITERIA:",
    criteria.trim(),
  ];
  if (examples && examples.length > 0) {
    lines.push("", "SEED EXAMPLES (match this style):", JSON.stringify({ cases: examples }, null, 2));
  }
  return lines.join("\n");
}

/**
 * Compile acceptance criteria into machine-checkable test cases.
 *
 * The cases are meant to be APPROVED (or lightly edited) by a human, not blindly
 * trusted — approval, not authorship, is the human bar, and the whole point is that
 * approving is cheaper than writing. Returns the cases and the envelope; on a
 * non-`ok` envelope `cases` is empty and `result.status` says why.
 */
export async function compileCases(
  criteria: string,
  opts: CompileOptions = {},
): Promise<CompileOutcome> {
  const spec: CloneSpec = {
    key: opts.key ?? "verify/compiler/0",
    role: "compiler",
    model: opts.model ?? "sonnet",
    prompt: buildPrompt(criteria, opts.count ?? 8, opts.examples),
    systemPrompt: COMPILER_SYSTEM,
    outputSchema: casesSchema as unknown as Record<string, unknown>,
    // Pure text transform — no tools, no dirs, nothing to touch. Default-deny.
    tools: [],
  };

  const run = opts.run ?? ((s: CloneSpec) => runClone<CasesPayload>(s, opts.runnerOptions));
  const result = await run(spec);
  const cases = result.status === "ok" && result.payload ? result.payload.cases : [];
  return { cases, result };
}
