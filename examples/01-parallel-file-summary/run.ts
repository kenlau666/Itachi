/**
 * Example 01 — Parallel file summary (RUNNABLE, real subagents).
 *
 * Spawns one cheap `executor` (haiku) clone per file in a directory, each
 * returning {path, summary} under its own key. A single frontier `judge` (opus)
 * clone then merges the summaries into one ranked digest. Demonstrates the full
 * loop: decompose -> sliding-window fan-out (cap 5) -> store -> frontier merge.
 *
 * This spends real tokens, so it is gated behind ITACHI_E2E=1.
 *
 *   npm run example:filesum
 *   # or against your own dir:
 *   ITACHI_E2E=1 node examples/01-parallel-file-summary/run.ts /path/to/dir
 */

import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { runJob, type Pattern } from "../../src/core/orchestrator.ts";
import { mapItems, type MapItemsGoal } from "../../src/patterns/map-items.ts";
import { cloneFromRole } from "../../src/roles/role.ts";
import { executor, judge } from "../../src/roles/index.ts";
import { runClone } from "../../src/core/runner.ts";
import { summarySchema, digestSchema, type Summary, type Digest } from "../../src/memory/schemas.ts";

if (!process.env.ITACHI_E2E) {
  console.log(
    "This example spawns real clones and spends tokens.\n" +
      "Run it with:  ITACHI_E2E=1 node examples/01-parallel-file-summary/run.ts [dir]",
  );
  process.exit(0);
}

const dir = process.argv[2] ?? join(import.meta.dirname, "sample");
const entries = await readdir(dir, { withFileTypes: true });
const files = entries
  .filter((e) => e.isFile() && !e.name.startsWith("."))
  .map((e) => e.name)
  .slice(0, 8);

if (files.length === 0) {
  console.error(`No files found in ${dir}`);
  process.exit(1);
}

console.log(`Summarizing ${files.length} file(s) from ${dir} with haiku clones (cap 5)...`);

const goal: MapItemsGoal<string> = {
  job: "filesum",
  items: files,
  role: executor,
  promptFor: (file) =>
    `Read the file at ${join(dir, file)} and produce a concise summary. ` +
    `Set "path" to "${file}".`,
  schema: summarySchema,
  cloneOverrides: { addDirs: [dir], maxBudgetUsd: 0.1 },
};

const { output, report, store } = await runJob<MapItemsGoal<string>, Summary, Digest | null>({
  goal,
  pattern: mapItems as Pattern<MapItemsGoal<string>>,
  maxConcurrency: 5,
  merge: async (s) => {
    const summaries = s.payloads();
    if (summaries.length === 0) return null;
    const mergeClone = cloneFromRole(judge, {
      key: "filesum/judge/merge",
      prompt:
        "Here are per-file summaries as JSON. Produce a ranked digest: a one-line " +
        "headline, then the files ranked by importance with a short reason each.\n\n" +
        JSON.stringify(summaries, null, 2),
      outputSchema: digestSchema,
      maxBudgetUsd: 0.3,
    });
    const res = await runClone<Digest>(mergeClone);
    if (res.status !== "ok") {
      console.error(`Merge clone failed: ${res.status} — ${res.error}`);
      return null;
    }
    return res.payload;
  },
});

console.log("\n=== Per-clone report ===");
for (const c of report.clones) {
  console.log(`  ${c.status.padEnd(14)} ${c.key}  ($${c.costUsd.toFixed(4)}, ${c.durationMs}ms)`);
}
console.log(
  `\nTotals: ${report.ok}/${report.total} ok, $${report.totalCostUsd.toFixed(4)} spent`,
);
if (store.failures().length > 0) {
  console.log(`Failures: ${store.failures().map((f) => `${f.key} (${f.status})`).join(", ")}`);
}

console.log("\n=== Merged digest ===");
console.log(JSON.stringify(output, null, 2));
