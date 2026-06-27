# Safety & Control Model

> **Status: Phases 1–5 implemented (hardened by adversarial review).** The
> control model for running a high-autonomy "self-clone." Decision record:
> [ADR-0007](design-decisions.md#adr-0007). Container usage:
> [../docker/README.md](../docker/README.md).

## Local now, cloud soon (design consequence)

Every control component is an **interface with a local default**, so moving the
orchestrator to the cloud is a config swap, not a rewrite:

| Component | Local default (now) | Cloud impl (later) |
|-----------|---------------------|--------------------|
| Approval (`ApprovalChannel`) | `CliPromptChannel` / `AutoDenyChannel` | `CallbackChannel` → webhook / Slack / web UI |
| Audit (`AuditSink`) | `JsonlAuditSink` (file) | durable object-store / log-service sink |
| Credentials (`ActionBroker`) | `HandlerBroker` (env-backed) | secrets-manager-backed broker |
| Containment (`IsolationLevel`) | `container` (portable!) ✅ | same backend, cloud orchestrator → `vm` (VmProvider) ✅ |

The `container` tier is **portable** — the same `SandboxRunner` backend runs on
local Docker and on a cloud orchestrator, so Phase 4 work carries over directly.
Only the `vm` tier is cloud-native net-new.

> ⚠️ **`worktree` is reversibility, not a security boundary.** It shares your
> filesystem, `~/.aws`, and network. Until `container` (Phase 4) ships, a
> worktree clone must get **no secrets and no network** — control comes from the
> broker + gate + minimal tools, never from the worktree itself.

## The goal, stated honestly

You cannot *guarantee* a capable open-ended agent stays well-behaved by rules
alone — that's an unsolved research problem. So we do not try. The goal is:

> Make the clone's **worst case bounded and reversible.**

We bound what the clone **can** do (capability + containment), not what it
**wants** to do (behavior). If the worst it can do is trash a sandbox you
recreate in seconds, "out of control" stops being dangerous.

**Core inversion:** a clone never gets to *do* irreversible things. It *proposes*
them; a gated orchestrator (with you in the loop for one-way doors) *commits*
them. This generalizes Itachi principle #5 ("the orchestrator merges, never
re-does") to effects, not just text.

## Threat model — what "out of control" concretely means

| Class | Examples | Reversible? |
|-------|----------|-------------|
| Read/compute | read files, search, summarize | yes (no effect) |
| Scoped write | edit files in a working copy / scratch branch | yes (discard the copy) |
| **One-way doors** | push to main, send/publish, spend money, deploy, delete data, change external state | **no** |
| Resource abuse | runaway loops, token/$ burn, fork bombs | bounded by limits |
| Exfiltration | leak secrets/data over the network | prevent by egress control |

Everything in the design below exists to push actions *up* the table (make them
reversible) or *gate* the ones that can't move.

## Three pillars (defense in depth — each assumes the others fail)

1. **Least privilege** — the clone is granted exactly the tools, dirs,
   credentials, and network its task needs. Never "all." Default deny.
2. **Containment** — it executes inside a boundary (worktree → container → VM)
   so misbehavior is confined, not loose on your host with your auth.
3. **Reversibility + gates** — reversible actions run autonomously; one-way
   doors queue for explicit human approval. Fail closed when uncertain.

## Design

The whole model slots into the existing **`runFn` seam** (scheduler takes an
injected runner) and **propose-then-merge** flow. The orchestrator, scheduler,
and store keep their current shape.

### 1. Runner abstraction + isolation tiers

Promote the current `runClone` into one implementation of a `CloneRunner`:

```ts
interface CloneRunner {
  run(spec: CloneSpec, ctx: RunContext): Promise<CloneResult>;
}
```

- `CliRunner` — today's behavior (refactor, no change).
- `SandboxRunner` — builds the same `claude` argv but executes it inside an
  isolation boundary, injecting only brokered task-scoped creds (never your host
  env) and scoping `--add-dir` to the sandbox workdir.

`CloneSpec` gains `isolation`:

```ts
type IsolationLevel =
  | "inherit"    // host process + your auth — DEV ONLY, explicit logged opt-in
  | "worktree"   // git worktree, scoped cwd — cheap filesystem reversibility
  | "container"  // docker/podman: own FS, no host secrets, egress policy
  | "vm";        // ephemeral micro-VM / cloud sandbox — strongest
```

**Default for a self-clone job: `container`** (fall back to `worktree` with a
loud warning if no container runtime; **never silently `inherit`**).

### 2. Capabilities — declared, default-deny

```ts
interface Capabilities {
  fs?: { read?: string[]; write?: string[] };  // path allowlists
  net?: string[];                               // host allowlist (egress)
  // secrets are referenced by name, never inlined
  secrets?: string[];                           // e.g. ["GITHUB_TOKEN"]
}
```

Anything not listed is denied. The sandbox enforces `fs`/`net`; the broker (below)
enforces `secrets`.

### 3. Action policy + approval gate (the one-way-door control)

A clone with effects does **not** perform them. It returns a structured
`ActionRequest[]` in its payload. The orchestrator classifies each:

```ts
type Disposition = "auto" | "approve" | "deny";

interface ActionPolicy {
  classify(action: ActionRequest): Disposition;
}
```

- **auto** — reversible / on the allowlist → executed and logged.
- **approve** — irreversible, outward-facing, or **uncertain** → enqueued for
  human approval (fail closed: unknown ⇒ approve, never auto).
- **deny** — outside declared capabilities → rejected and logged.

Approved actions are executed by an **`ActionBroker`** that holds the real
credentials — the only component that can touch the outside world. The clone
never sees a usable secret.

### 4. Kill switch + budgets

- A single `AbortController`/token: cancel ⇒ SIGKILL all clones, tear down
  sandboxes, revoke the broker token. One stop, one revocation point.
- Hard limits already exist (`maxBudgetUsd`, `timeoutMs`, depth-2, concurrency).
  Add a **job-level aggregate budget** so a fan-out can't sum its way past a cap.

### 5. Append-only audit log

Every spawn (argv, isolation, capabilities), every `ActionRequest` + its
disposition + timestamp, every cost, every result → an append-only JSONL event
log (extend `ResultStore.persist`). If you can't see what it did, you can't
control it. Optional hash-chaining for tamper-evidence.

## What changes where

| File | Change |
|------|--------|
| `src/core/runner.ts` → `src/runners/cli.ts` | Refactor into `CliRunner` behind `CloneRunner` |
| `src/runners/sandbox.ts` (new) | `SandboxRunner` + isolation backends |
| `src/safety/policy.ts` (new) | `ActionRequest`, `ActionPolicy`, default-deny classifier |
| `src/safety/broker.ts` (new) | `ActionBroker` — holds creds, executes approved effects |
| `src/safety/approval.ts` (new) | Approval queue + human-approval interface |
| `src/safety/audit.ts` (new) | Append-only event log |
| `src/core/clone.ts` | Add `isolation`, `capabilities` fields |
| `src/core/orchestrator.ts` | Route `ActionRequest`s through policy/gate; wire kill switch + aggregate budget |
| `src/config/defaults.ts` | Default isolation = `container`; default policy = fail-closed |
| `src/core/scheduler.ts`, `src/memory/store.ts` | **Unchanged** |

## Defaults (all fail-closed)

- Isolation defaults to `container`; `inherit` requires an explicit, logged flag.
- Action policy denies → requires approval for anything not provably reversible.
- Capabilities empty ⇒ no fs-write, no network, no secrets.
- Uncertain classification ⇒ treat as a one-way door (approve), never auto.

## Phased implementation

1. ✅ **Seam + audit** — `CloneRunner` (`runner-types.ts`), `CliRunner`, append-only
   `AuditSink` (`safety/audit.ts`). No behavior change for existing jobs.
2. ✅ **Worktree isolation** — `SandboxRunner` worktree backend (`runners/sandbox.ts`);
   scopes the clone to a throwaway worktree, disposes after.
3. ✅ **Policy + approval gate + broker** — `safety/{policy,approval,broker,gate}.ts`,
   wired into `runJob` via `opts.safety`. Clones propose `actions`; the gate
   classifies → approves → executes. Fails closed.
4. ✅ **Container isolation + egress allowlist** — `runners/container.ts`
   (`buildContainerArgs` pure + `containerWrapper`); wraps the clone in
   `docker run` with own FS, no host secrets, resource caps, controllable
   network. Egress allow-listing = bring a proxy-restricted network (see
   [../docker/README.md](../docker/README.md)). Reference image:
   `docker/clone.Dockerfile`.
5. ✅ **VM / cloud sandbox** — `runners/vm.ts`: a `VmProvider` seam (no hardcoded
   cloud) + `CommandVmProvider` reference adapter for any launcher CLI. Each
   clone gets a stable sandbox name; abort/timeout calls `provider.teardown`.
   Plug in Fly Machines / Fargate / Firecracker / e2b here.

```ts
import { CommandVmProvider } from "itachi";
await runJob({
  goal, pattern, merge,
  isolation: "vm",
  vm: new CommandVmProvider({
    launcher: ["flyctl", "machine", "run", "--rm", "--name", "{name}", "my/clone-img"],
    teardown: ["flyctl", "machine", "stop", "{name}"],
  }),
});
```

Phases 1–3 cover ~80% of the risk and are pure additions to the existing seams.

## Using it (Phase 1–3)

```ts
import { runJob, defaultPolicy, CallbackChannel, HandlerBroker, JsonlAuditSink } from "itachi";

const { report } = await runJob({
  goal, pattern, merge,
  isolation: "worktree",                       // interim containment (local)
  safety: {
    policy: defaultPolicy({ autoKinds: ["fs.write.sandbox"] }),
    approval: new CallbackChannel(async (a) => askHuman(a)),  // one-way doors gated
    broker: new HandlerBroker({ "git.push": pushHandler }),   // holds the creds
    audit: new JsonlAuditSink("./itachi-audit.jsonl"),
    signal: abortController.signal,            // kill switch
  },
});
// report.actions shows every proposed action and its disposition.
```

Clones emit proposed effects in their output schema as
`{ ..., actions: [{ id, kind, summary, params }] }`; a sandboxed clone with no
creds/network physically cannot perform them itself — it is forced to propose.

## Hardening (post adversarial review, 2026-06-27)

A multi-agent adversarial review found 9 real defects; all are fixed:

| Fix | What it addresses |
|-----|-------------------|
| Gate honors the kill switch | Once `signal` aborts, every proposed action is a hard deny — actions from already-finished clones no longer execute post-abort. |
| Container teardown by name | Each container runs with `--name itachi-<key>-<index>` + `--init`; on abort/timeout the runner runs `docker kill <name>` (SIGKILLing the docker *client* alone left the container running). |
| Worktree sets cwd | The clone's process `cwd` is the worktree (not just an extra `--add-dir`), so it can't edit the real repo. `RunContext.cwd` threads it through. |
| Abort-aware retry | `runClone` refuses to (re)spawn once the signal is aborted. |
| Gate loop robustness | `extractActions` validates each element; per-action `try/catch` denies-and-continues; capped at `MAX_ACTIONS_PER_CLONE`. |
| Safe audit | `safeRecord` swallows sink failures (no orchestrator crash); JSONL written `0o600`. |
| Worktree dispose | Prunes/removes stale worktrees before `add` and on dispose failure. |

Process-group kill: clones spawn `detached` and are killed by group, so descendant tool subprocesses die too.

Residual (minor): a dedicated `kill` audit event is not yet emitted on teardown.

## Open decision (for review)

**Sandbox backend.** Recommended: **Docker/Podman** as the primary `container`
tier, with `worktree` as the always-available lightweight tier and a cloud
micro-VM as an optional `vm` tier. Confirm the environment you want before
Phase 4 — it determines the `SandboxRunner` backend implementation.
