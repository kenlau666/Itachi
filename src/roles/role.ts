/**
 * Role — a reusable clone profile: model + tool scope + system prompt + an
 * optional default output schema. Roles encode principles #2 and #3: minimal
 * tools, and a model matched to the task's complexity.
 */

import type { ModelAlias } from "../config/models.ts";
import type { CloneSpec } from "../core/clone.ts";

export interface Role {
  name: string;
  model: ModelAlias;
  /** The tools this role's clones may use. Keep minimal. */
  tools: string[];
  systemPrompt: string;
  defaultSchema?: Record<string, unknown>;
}

/**
 * Build a concrete CloneSpec from a role. Caller supplies the per-clone bits
 * (key, prompt); any field can be overridden. Overrides win over role defaults.
 */
export function cloneFromRole(
  role: Role,
  spec: { key: string; prompt: string } & Partial<CloneSpec>,
): CloneSpec {
  return {
    role: role.name,
    model: role.model,
    systemPrompt: role.systemPrompt,
    tools: role.tools,
    outputSchema: role.defaultSchema,
    ...spec,
  };
}
