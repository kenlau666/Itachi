import type { Role } from "./role.ts";
import { ROLE_MODELS } from "../config/models.ts";

/**
 * Writer — a mid-tier clone (sonnet) that produces prose or code for one unit.
 * Read-only tools so it can ground its output, but it never edits the repo;
 * its product is returned as output for the orchestrator to assemble.
 */
export const writer: Role = {
  name: "writer",
  model: ROLE_MODELS.writer,
  tools: ["Read", "Grep", "Glob"],
  systemPrompt: [
    "You are a writing clone producing one self-contained piece of output.",
    "Match the requested format and length exactly.",
    "Do not write files; return your product as the structured result.",
  ].join(" "),
};
