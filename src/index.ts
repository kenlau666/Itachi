/**
 * Itachi — Shadow Clone Framework.
 *
 * Spawn, scope, and merge parallel Claude Code subagents. Talk only to the
 * orchestrator: `runJob({ goal, pattern, merge })`.
 */

export * from "./core/index.ts";
export * from "./runners/index.ts";
export * from "./safety/index.ts";
export * from "./roles/index.ts";
export * from "./patterns/index.ts";
export * from "./verify/index.ts";
export { ResultStore } from "./memory/store.ts";
export { type ParsedKey, jobKey, parseKey } from "./memory/keys.ts";
export * from "./memory/schemas.ts";
export { type ModelAlias, type CostTier, type ModelInfo, MODELS, ROLE_MODELS } from "./config/models.ts";
export { type ItachiDefaults, defaults } from "./config/defaults.ts";
