# CLI Mapping

All `claude` CLI knowledge lives here and in `src/core/runner.ts` — the only
file that touches the CLI. If you change how clones are spawned or parsed, this
is the doc to update.

## CloneSpec → `claude` argv (`buildArgs`)

| Spec field | Flag | Notes |
|------------|------|-------|
| `prompt` | `-p <prompt>` | Headless print mode |
| (always) | `--output-format json` | So we get cost/usage metadata, not just text |
| `model` | `--model <alias>` | `haiku` / `sonnet` / `opus` or a full id; passed through |
| (always) | `--permission-mode <mode>` | Default `bypassPermissions` (see Gotchas) |
| (always) | `--no-session-persistence` | Clones are stateless; don't persist sessions |
| `systemPrompt` | `--append-system-prompt <s>` | The role's persona |
| `outputSchema` | `--json-schema <json>` | The CLI **enforces** the output shape |
| `tools` | `--tools <csv>` | The available built-in tool set; empty string = no tools |
| `addDirs` | `--add-dir <d...>` | Variadic; directories the clone may touch |
| `maxBudgetUsd` | `--max-budget-usd <n>` | Cost ceiling; omitted when ≤0 |

`timeoutMs` and `maxAttempts` are enforced by the runner, not the CLI.

## CLI JSON → CloneResult (`interpretOutput`)

The `claude --output-format json` envelope fields we read:

| CLI field | Maps to |
|-----------|---------|
| `result` | `payload` (via `extractPayload`) |
| `is_error` / `subtype` | `status` (`failed`, or `budget_exceeded` if subtype contains "budget") |
| `total_cost_usd` | `meta.costUsd` |
| `num_turns` | `meta.numTurns` |
| `duration_ms` | `meta.durationMs` (falls back to measured wall-clock) |
| `session_id` | `meta.sessionId` |

`extractPayload`: objects pass through; JSON strings are parsed; non-JSON
strings pass through as-is (plain-text clones); null/empty → `empty` status.

## Status classification

| Situation | Status |
|-----------|--------|
| Parsed `ok` payload present | `ok` |
| Process killed at timeout | `timeout` |
| Spawn error / non-zero exit with no parseable JSON | `failed` |
| `is_error` with budget subtype | `budget_exceeded` |
| `result` empty/blank | `empty` |
| `outputSchema` set but payload not an object | `invalid_schema` |

Only `failed` and `timeout` are retried (transient). The rest are deterministic
and returned as-is.

## Gotchas (learned the hard way)

- **Do not use `--bare`.** It forces auth to `ANTHROPIC_API_KEY`/`apiKeyHelper`
  and never reads OAuth/keychain — which **breaks subscription auth**, the whole
  reason we chose the CLI over the SDK.
- **`--tools ""` (empty) means no tools**, which is correct for a tool-less
  clone (e.g. the `judge` role). `--tools` defines the *available* set; it is
  the real scope boundary, not `--allowedTools`.
- **`permissionMode: bypassPermissions`** is the default because clones run
  headlessly (no TTY to answer a prompt) and are already scoped by `tools` /
  `addDirs`. Only run clones in trusted directories. Switch in
  `src/config/defaults.ts` for a stricter mode.
- **`--add-dir` is variadic** — pass all dirs after one flag, not one flag each.
- **`--json-schema` enforcement is the CLI's job**, so the orchestrator can
  trust the shape of every `ok` payload without re-validating.
