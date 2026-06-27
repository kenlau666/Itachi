# Example 03 — Batch Refactor (stub)

**Status:** documented, not yet implemented.

**Shape:** one `executor` clone per file to be refactored, scoped with
`tools: ["Read"]` and `addDirs` limited to that file's directory, each returning
the proposed new contents as structured output. The orchestrator's `merge`
writes the accepted changes — keeping with principle #5, the clones produce
output and the orchestrator applies it; clones never edit shared state in
parallel.

**Why output-then-apply instead of letting clones edit:** parallel writers to a
shared tree is exactly the hidden-write-conflict failure mode the framework
avoids. Each clone returns a patch; the orchestrator applies them serially after
all clones finish, so a failed clone leaves the tree untouched.

**Caution:** this is the one example where clones touch real files. Keep
`tools` minimal (`Read` only — the clone proposes, it does not write) and scope
`addDirs` tightly. Consider `isolation: worktree`-style separation if you adapt
clones to write directly.
