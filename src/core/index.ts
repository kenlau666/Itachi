/** Core public surface: the clone/orchestrator/wave-runner abstractions. */

export {
  type CloneSpec,
  type IsolationLevel,
  type Capabilities,
  assertUniqueKeys,
} from "./clone.ts";
export { type CloneRunner, type RunContext } from "./runner-types.ts";
export {
  type CloneStatus,
  type CloneMeta,
  type CloneResult,
  isOk,
  failedResult,
} from "./result.ts";
export {
  type RunnerOptions,
  type CommandWrapper,
  buildArgs,
  interpretOutput,
  runClone,
} from "./runner.ts";
export {
  type RunFn,
  type PoolOptions,
  runPool,
  runWaves,
} from "./scheduler.ts";
export {
  type DecomposeContext,
  type Pattern,
  type CloneReportEntry,
  type JobReport,
  type MergeFn,
  type RunJobOptions,
  type JobOutcome,
  runJob,
} from "./orchestrator.ts";
export { currentDepth, assertCanSpawn, childDepthEnv } from "./depth.ts";
