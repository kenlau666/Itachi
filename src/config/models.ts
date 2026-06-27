/**
 * Model registry and the cheap-vs-frontier assignment strategy.
 *
 * Principle #3: cheap models for execution, frontier models for judgment.
 * The `claude` CLI accepts these aliases directly via `--model`, so a clone's
 * `model` field is passed straight through.
 */

export type ModelAlias = "haiku" | "sonnet" | "opus" | (string & {});

export type CostTier = "cheap" | "mid" | "frontier";

export interface ModelInfo {
  id: string;
  tier: CostTier;
}

export const MODELS: Record<string, ModelInfo> = {
  haiku: { id: "haiku", tier: "cheap" },
  sonnet: { id: "sonnet", tier: "mid" },
  opus: { id: "opus", tier: "frontier" },
};

/** Default model per role kind. Execution is cheap; judgment is frontier. */
export const ROLE_MODELS = {
  executor: "haiku",
  researcher: "sonnet",
  writer: "sonnet",
  judge: "opus",
} as const satisfies Record<string, ModelAlias>;
