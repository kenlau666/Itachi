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
| `runJob` | core/orchestrator.ts | `<G,T,O>(opts: RunJobOptions<G,T,O>) => Promise<JobOutcome<T,O>>` | Run a full job: decompose → schedule → store → merge |
| `runClone` | core/runner.ts | `<T>(spec: CloneSpec, opts?: RunnerOptions) => Promise<CloneResult<T>>` | Run one clone end-to-end, with retry and dry-run |
| `buildArgs` | core/runner.ts | `(spec: CloneSpec, opts?: RunnerOptions) => string[]` | Map a `CloneSpec` to the exact `claude` argv |
| `interpretOutput` | core/runner.ts | `<T>(spec, outcome, attempt, fallbackMs) => CloneResult<T>` | Turn a raw spawn outcome into a `CloneResult` |
| `runPool` | core/scheduler.ts | `<T>(specs, runFn, opts?) => Promise<CloneResult<T>[]>` | Sliding-window concurrency limiter (results in input order) |
| `runWaves` | core/scheduler.ts | `<T>(specs, runFn, opts?) => Promise<CloneResult<T>[]>` | Barrier mode: sequential waves of size `maxConcurrency` |
| `assertUniqueKeys` | core/clone.ts | `(specs: CloneSpec[]) => void` | Throw if any clone keys collide before spawning |
| `isOk` | core/result.ts | `<T>(r: CloneResult<T>) => r is CloneResult<T> & {payload: T}` | Narrowing guard for successful results |
| `failedResult` | core/result.ts | `<T>(key, role, model, status, error, attempts?) => CloneResult<T>` | Build a non-ok envelope with zeroed metadata |
| `cloneFromRole` | roles/role.ts | `(role: Role, spec: {key,prompt} & Partial<CloneSpec>) => CloneSpec` | Build a concrete `CloneSpec` from a role |
| `currentDepth` | core/depth.ts | `() => number` | Read the current `ITACHI_DEPTH` |
| `assertCanSpawn` | core/depth.ts | `(limit?: number) => void` | Throw if at/over the depth limit |
| `childDepthEnv` | core/depth.ts | `() => Record<string,string>` | Env overlay incrementing depth for a child |
| `jobKey` | memory/keys.ts | `(job, role, index) => string` | Build a `job/role/index` key |
| `parseKey` | memory/keys.ts | `(key: string) => ParsedKey \| null` | Parse a key back into its parts |

## Exported Class

| Class | File | Description |
|-------|------|-------------|
| `ResultStore<T>` | memory/store.ts | Orchestrator-owned result map: `set`/`get`/`has`/`keys`/`all`/`ok`/`failures`/`payloads`/`toJSON`/`persist` |

## Exported Types

| Type | File | Description |
|------|------|-------------|
| `CloneSpec` | core/clone.ts | Declarative unit-of-work spec for one clone |
| `CloneStatus` | core/result.ts | `ok\|failed\|timeout\|empty\|invalid_schema\|budget_exceeded` |
| `CloneMeta` | core/result.ts | Per-clone cost/duration/turns/session metadata |
| `CloneResult<T>` | core/result.ts | Result envelope: key, role, status, payload, error, meta |
| `RunnerOptions` | core/runner.ts | CLI path, dry-run, spawn override, permission mode |
| `RunFn<T>` / `PoolOptions` | core/scheduler.ts | Scheduler runner signature and pool options |
| `DecomposeContext` / `Pattern<G>` | core/orchestrator.ts | Decompose context and pattern interface |
| `CloneReportEntry` / `JobReport` | core/orchestrator.ts | Per-clone report row and aggregate job report |
| `MergeFn<T,O>` / `RunJobOptions<G,T,O>` / `JobOutcome<T,O>` | core/orchestrator.ts | Merge function, job options, job outcome |
| `Role` / `RoleName` | roles/ | Clone profile interface and registry key union |
| `ModelAlias` / `CostTier` / `ModelInfo` | config/models.ts | Model alias, cost tier, model metadata |
| `ItachiDefaults` | config/defaults.ts | Framework defaults shape |
| `ParsedKey` | memory/keys.ts | Parsed `job/role/index` parts |
| `MapItemsGoal<I>` / `FanOutResearchGoal` / `Section` / `SplitBySectionGoal` | patterns/ | Goal inputs per decomposition pattern |
| `Summary` / `Findings` / `Digest` | memory/schemas.ts | Payload shapes for the shared schemas |

## Exported Constants

| Constant | File | Value |
|----------|------|-------|
| `executor`, `researcher`, `writer`, `judge` | roles/ | Role profiles (haiku, sonnet, sonnet, opus) |
| `roles` | roles/index.ts | Registry of all roles |
| `mapItems`, `fanOutResearch`, `splitBySection` | patterns/ | Decomposition `Pattern` objects |
| `MODELS` | config/models.ts | Model registry keyed by alias |
| `ROLE_MODELS` | config/models.ts | Default model per role (executor→haiku, researcher/writer→sonnet, judge→opus) |
| `defaults` | config/defaults.ts | maxConcurrency=5, depthLimit=2, timeoutMs=300000, maxBudgetUsd=1.0, maxAttempts=2 |
| `summarySchema`, `findingsSchema`, `digestSchema` | memory/schemas.ts | Shared JSON-Schema literals for clone output |

---

Internal structure: See `CLAUDE.md`
