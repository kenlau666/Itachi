# Example 01 — Parallel File Summary

The "hello world" of the framework. End-to-end, with real subagents.

**Shape:** one cheap `executor` (haiku) clone per file → sliding-window fan-out
(cap 5) → `judge` (opus) merges the summaries into one ranked digest.

This is the canonical Itachi loop and the cheap/frontier split in miniature:
the grunt work (read + summarize each file) goes to haiku; the one piece of
judgment (rank and synthesize) goes to opus.

## Run it

```bash
# uses the bundled sample/ directory
npm run example:filesum

# or point it at your own directory
ITACHI_E2E=1 node examples/01-parallel-file-summary/run.ts /path/to/dir
```

It spends real tokens, so it is gated behind `ITACHI_E2E=1`. Without that env
var it prints usage and exits.

## What to look at

- `run.ts` — the whole job is ~30 lines: build the goal, pick `mapItems`, and
  supply a `merge` that spawns the judge clone.
- The printed **per-clone report** shows each clone's status and cost — note
  that a failed clone shows up here as a non-`ok` row, never silently dropped.
