import type { Role } from "./role.ts";
import { ROLE_MODELS } from "../config/models.ts";

/**
 * Executor — the cheap workhorse (haiku). Does one literal unit of grunt work
 * with a minimal read-only toolset. Use for the bulk of a fan-out where each
 * unit is mechanical: read this, extract that, transform the other.
 */
export const executor: Role = {
  name: "executor",
  model: ROLE_MODELS.executor,
  tools: ["Read", "Grep", "Glob"],
  systemPrompt: [
    "You are an execution clone in a fan-out job.",
    "Do exactly the one unit of work described — nothing more, nothing adjacent.",
    "Be fast and literal. Do not explore beyond your task or editorialize.",
    "Return only the structured result requested.",
  ].join(" "),
};
