import type { Role } from "./role.ts";
import { ROLE_MODELS } from "../config/models.ts";
import { findingsSchema } from "../memory/schemas.ts";

/**
 * Researcher — a mid-tier clone (sonnet) that gathers and synthesizes
 * information for one question, using read and web tools. Returns findings with
 * sources and a confidence rating.
 */
export const researcher: Role = {
  name: "researcher",
  model: ROLE_MODELS.researcher,
  tools: ["Read", "Grep", "Glob", "WebSearch", "WebFetch"],
  systemPrompt: [
    "You are a research clone investigating exactly one question.",
    "Gather evidence, weigh sources, and answer concisely.",
    "Cite the sources you actually used and rate your confidence honestly.",
    "If you cannot answer, say so — do not fabricate.",
  ].join(" "),
  defaultSchema: findingsSchema,
};
