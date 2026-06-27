# Itachi Knowledge Base

This `docs/` directory is the deep, growing knowledge base. `CLAUDE.md` at the
repo root stays lean (it is auto-loaded into every Claude Code session, so it
must stay small) and **routes** here. Read the one doc relevant to your task —
don't load all of them.

## Index

| Doc | Read when you are… |
|-----|--------------------|
| [architecture.md](architecture.md) | Working on the engine — orchestrator, scheduler, runner, store; need the full lifecycle and module responsibilities |
| [cli-mapping.md](cli-mapping.md) | Touching `runner.ts` or anything about the `claude` CLI — flag mapping, output parsing, status classification, gotchas |
| [design-decisions.md](design-decisions.md) | Asking "why is it built this way?" — the ADR log (transport, failure, scheduling, substrate, deferrals) |
| [safety.md](safety.md) | Running a high-autonomy clone — the control model: isolation, capabilities, approval gate, kill switch |
| [extending.md](extending.md) | Adding a role, pattern, schema, or example |
| [roadmap.md](roadmap.md) | Planning future work — non-Claude routing and other deferred directions |

## How this knowledge base grows (convention)

Keep the two tiers honest as the project grows:

1. **`CLAUDE.md` stays a router.** Add only short, always-relevant facts
   (commands, invariants, conventions) and a Knowledge Map row pointing here.
   If a fact needs more than a line or two, it belongs in a `docs/` file.
2. **One topic per doc.** When a new subsystem or concern appears, add a new
   `docs/<topic>.md` and a row to the Index above **and** to the Knowledge Map
   in `CLAUDE.md`. Don't grow one doc into a junk drawer.
3. **Decisions are append-only.** New architectural choices get a new ADR
   appended to [design-decisions.md](design-decisions.md) — never rewrite
   history; supersede it (mark the old one `Superseded by ADR-NNNN`).
4. **Never `@import` docs into `CLAUDE.md`.** Imports auto-load into every
   session and re-bloat context — the exact problem this structure avoids.
   Pointers ("read X when Y"), not inlines.
5. **Verify before you write.** Docs describe real code. If you change behavior,
   update the doc in the same change. The `/ctx:update` skill can help refresh
   `CLAUDE.md` + `EXPORTS.md` after structural changes.
