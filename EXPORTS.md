# itachi

Shadow Clone Framework — spawn, scope, and merge parallel Claude Code subagents. Import path: `itachi`

## Package Info

| Property | Value |
|----------|-------|
| Import Path | `itachi` (resolves to `./src/index.ts`) |
| Language | TypeScript (ESM, Node >=23) |
| Type | library |
| Runtime deps | none |

## Exported Functions

| Function | File | Signature | Purpose |
|----------|------|-----------|---------|
| `runJob` | core/orchestrator.ts | `<G,T,O>(opts: RunJobOptions<G,T,O>) => Promise<JobOutcome<T,O>>` | Run a full job: decompose → schedule → store → gate actions → merge |
| `runClone` | core/runner.ts | `<T>(spec: CloneSpec, opts?: RunnerOptions) => Promise<CloneResult<T>>` | Run one clone end-to-end, with retry and dry-run |
| `buildArgs` | core/runner.ts | `(spec: CloneSpec, opts?: RunnerOptions) => string[]` | Map a `CloneSpec` to the exact `claude` argv |
| `interpretOutput` | core/runner.ts | `<T>(spec, outcome, attempt, fallbackMs) => CloneResult<T>` | Turn a raw spawn outcome into a `CloneResult` |
| `runPool` | core/scheduler.ts | `<T>(specs, runFn, opts?) => Promise<CloneResult<T>[]>` | Sliding-window concurrency limiter (results in input order) |
| `runWaves` | core/scheduler.ts | `<T>(specs, runFn, opts?) => Promise<CloneResult<T>[]>` | Barrier mode: sequential waves of size `maxConcurrency` |
| `assertUniqueKeys` | core/clone.ts | `(specs: CloneSpec[]) => void` | Throw if any clone keys collide before spawning |
| `isOk` | core/result.ts | `<T>(r: CloneResult<T>) => r is CloneResult<T> & {payload: T}` | Narrowing guard for successful results |
| `failedResult` | core/result.ts | `<T>(key, role, model, status, error, attempts?) => CloneResult<T>` | Build a non-ok envelope with zeroed metadata |
| `cloneFromRole` | roles/role.ts | `(role: Role, spec: {key,prompt} & Partial<CloneSpec>) => CloneSpec` | Build a concrete `CloneSpec` from a role |
| `currentDepth` / `assertCanSpawn` / `childDepthEnv` | core/depth.ts | depth-limit helpers | Read/enforce/propagate `ITACHI_DEPTH` |
| `jobKey` / `parseKey` | memory/keys.ts | `(job,role,index)=>string` / `(key)=>ParsedKey\|null` | Build / parse a `job/role/index` key |
| `processActions` | safety/gate.ts | `(results: CloneResult[], safety?: SafetyConfig) => Promise<ActionOutcome[]>` | Classify → approve → execute clone-proposed actions (fail-closed) |
| `extractActions` | safety/gate.ts | `(payload: unknown) => ActionRequest[]` | Pull the `actions` array out of a clone payload |
| `defaultPolicy` | safety/policy.ts | `(opts?: DefaultPolicyOptions) => ActionPolicy` | Default-deny action classifier (auto for reversible kinds only) |
| `buildContainerArgs` | runners/container.ts | `(cfg, mount, cli, claudeArgs) => {cmd, args}` | Pure: container config + clone argv → runtime invocation |
| `containerWrapper` | runners/container.ts | `(cfg, mount) => CommandWrapper` | Wrap a clone's `claude` call in `docker run …` |
| `nowIso` | safety/audit.ts | `() => string` | ISO timestamp for audit events |
| `safeRecord` | safety/audit.ts | `(sink, event) => Promise<void>` | Record an audit event, swallowing sink failures |
| `compileCases` | verify/cases.ts | `(criteria: string, opts?: CompileOptions) => Promise<CompileOutcome>` | Compile human acceptance criteria into machine-checkable test cases (via `runClone`) |
| `runGradient` | verify/gradient.ts | `(cases, target, opts?) => Promise<Gradient>` | Score a target against cases → pass/fail + `passRate` (the progress gradient) |
| `exactCompare` | verify/gradient.ts | `(expected, actual) => boolean` | Default case comparison (trimmed exact match) |

## Exported Classes

| Class | File | Description |
|-------|------|-------------|
| `ResultStore<T>` | memory/store.ts | Orchestrator-owned result map: `set`/`get`/`has`/`keys`/`all`/`ok`/`failures`/`payloads`/`toJSON`/`persist` |
| `CliRunner` | runners/cli.ts | Default `CloneRunner`: spawns the `claude` CLI, emits spawn/result audit events |
| `SandboxRunner` | runners/sandbox.ts | `CloneRunner` wrapper applying per-clone isolation (`inherit`/`worktree`/`container`; `vm` pending) |
| `JsonlAuditSink` / `MemoryAuditSink` / `NullAuditSink` | safety/audit.ts | Append-only event sinks (file / in-memory / no-op) |
| `AutoDenyChannel` / `AutoApproveChannel` / `CallbackChannel` / `CliPromptChannel` | safety/approval.ts | Approval channels (deny-by-default; callback for cloud; prompt for local) |
| `HandlerBroker` | safety/broker.ts | Holds credentials; executes approved actions by kind. Clones never see secrets |
| `CommandVmProvider` | runners/vm.ts | Reference `VmProvider`: wraps the clone in a launcher CLI (`{name}` substitution) + teardown |

## Exported Types

| Type | File | Description |
|------|------|-------------|
| `CloneSpec` | core/clone.ts | Declarative unit-of-work spec (incl. `isolation`, `capabilities`) |
| `IsolationLevel` / `Capabilities` | core/clone.ts | `inherit\|worktree\|container\|vm`; declared fs/net/secret capabilities |
| `CloneStatus` / `CloneMeta` / `CloneResult<T>` | core/result.ts | Status taxonomy, per-clone metadata, result envelope |
| `RunnerOptions` / `CommandWrapper` | core/runner.ts | Runner options; spawn-command rewrite hook (used by container) |
| `CloneRunner` / `RunContext` | core/runner-types.ts | Execution seam interface; per-run signal + audit context |
| `RunFn<T>` / `PoolOptions` | core/scheduler.ts | Scheduler runner signature and pool options |
| `DecomposeContext` / `Pattern<G>` | core/orchestrator.ts | Decompose context and pattern interface |
| `CloneReportEntry` / `JobReport` | core/orchestrator.ts | Per-clone report row; aggregate report (incl. `actions: ActionOutcome[]`) |
| `MergeFn<T,O>` / `RunJobOptions<G,T,O>` / `JobOutcome<T,O>` | core/orchestrator.ts | Merge fn; job options (isolation/container/safety/runnerImpl); job outcome |
| `SandboxRunnerOptions` / `ExecFn` | runners/sandbox.ts | Sandbox config; injectable exec for tests |
| `ContainerConfig` / `ContainerMount` | runners/container.ts | Container runtime/image/network/mounts/limits config |
| `VmProvider` / `VmLaunchContext` / `CommandVmConfig` | runners/vm.ts | VM/cloud sandbox provider seam, launch context, command-adapter config |
| `AuditEvent` / `AuditSink` | safety/audit.ts | Audit event shape; sink interface |
| `ActionRequest` / `Disposition` / `ActionPolicy` / `DefaultPolicyOptions` | safety/policy.ts | Proposed action; auto/approve/deny; classifier interface + options |
| `ApprovalChannel` | safety/approval.ts | Human/automated approval interface |
| `ActionResult` / `ActionHandler` / `ActionBroker` | safety/broker.ts | Action execution result, handler fn, broker interface |
| `SafetyConfig` / `ActionOutcome` | safety/gate.ts | Safety wiring (policy/approval/broker/audit/signal); per-action outcome |
| `Role` / `RoleName` | roles/ | Clone profile interface and registry key union |
| `ModelAlias` / `CostTier` / `ModelInfo` | config/models.ts | Model alias, cost tier, model metadata |
| `ItachiDefaults` | config/defaults.ts | Framework defaults shape (incl. `isolation`) |
| `ParsedKey` | memory/keys.ts | Parsed `job/role/index` parts |
| `MapItemsGoal<I>` / `FanOutResearchGoal` / `Section` / `SplitBySectionGoal` | patterns/ | Goal inputs per decomposition pattern |
| `Summary` / `Findings` / `Digest` | memory/schemas.ts | Payload shapes for the shared schemas |
| `TestCase` / `CompileOptions` / `CompileOutcome` | verify/cases.ts | One checkable case; compiler options; cases + raw envelope |
| `CompareFn` / `Target` / `CaseRun` / `Gradient` / `GradientOptions` | verify/gradient.ts | Comparison fn; target under test; per-case run; gradient result; options |

## Exported Constants

| Constant | File | Value |
|----------|------|-------|
| `executor`, `researcher`, `writer`, `judge` | roles/ | Role profiles (haiku, sonnet, sonnet, opus) |
| `roles` | roles/index.ts | Registry of all roles |
| `mapItems`, `fanOutResearch`, `splitBySection` | patterns/ | Decomposition `Pattern` objects |
| `MODELS` / `ROLE_MODELS` | config/models.ts | Model registry; default model per role |
| `defaults` | config/defaults.ts | maxConcurrency=5, depthLimit=2, timeoutMs=300000, maxBudgetUsd=1.0, maxAttempts=2, isolation="inherit" |
| `summarySchema`, `findingsSchema`, `digestSchema` | memory/schemas.ts | Shared JSON-Schema literals for clone output |
| `casesSchema` | verify/cases.ts | JSON-Schema literal for the compiler's output (`{ cases: [...] }`) |
| `REVERSIBLE_DEFAULTS` | safety/policy.ts | Kinds auto-approved by default (`noop`, `log`, `fs.read`, `fs.write.sandbox`) |
| `MAX_ACTIONS_PER_CLONE` | safety/gate.ts | Per-clone proposed-action cap (`50`) — bounds the gate against giant arrays |
| `DEFAULT_IMAGE` / `DEFAULT_PIDS_LIMIT` | runners/container.ts | `itachi-clone:latest` / `256` |

---

Internal structure: See `CLAUDE.md` · Safety model: See `docs/safety.md`
