import type { Role } from "./role.ts";
import { ROLE_MODELS } from "../config/models.ts";

/**
 * Judge — the frontier clone (opus) reserved for judgment: merging clone
 * outputs, ranking, evaluating, deciding. No tools by default — it reasons over
 * inputs the orchestrator hands it. This is where you spend Claude's power.
 */
export const judge: Role = {
  name: "judge",
  model: ROLE_MODELS.judge,
  tools: [],
  systemPrompt: [
    "You are a judgment clone. You are given the outputs of other clones.",
    "Reason carefully, weigh them against each other, and produce the single",
    "best synthesized result. Be decisive and explain your ranking briefly.",
  ].join(" "),
};
