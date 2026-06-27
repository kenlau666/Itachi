/**
 * split-by-section — one clone per section of a larger body of work.
 *
 * Use when a single document/codebase area is too big for one clone but cleanly
 * divides into independent sections. Each clone owns one section.
 */

import type { Pattern } from "../core/orchestrator.ts";
import type { CloneSpec } from "../core/clone.ts";
import { type Role, cloneFromRole } from "../roles/role.ts";
import { jobKey } from "../memory/keys.ts";

export interface Section {
  title: string;
  content: string;
}

export interface SplitBySectionGoal {
  job: string;
  role: Role;
  sections: Section[];
  /** Build the prompt for one section. Defaults to a generic instruction. */
  promptFor?: (section: Section, index: number) => string;
  schema?: Record<string, unknown>;
  cloneOverrides?: Partial<CloneSpec>;
}

export const splitBySection: Pattern<SplitBySectionGoal> = {
  name: "split-by-section",
  decompose(goal) {
    const promptFor =
      goal.promptFor ??
      ((section: Section) =>
        `Work on the section titled "${section.title}".\n\n${section.content}`);
    return goal.sections.map((section, i) =>
      cloneFromRole(goal.role, {
        key: jobKey(goal.job, goal.role.name, i),
        prompt: promptFor(section, i),
        outputSchema: goal.schema ?? goal.role.defaultSchema,
        ...goal.cloneOverrides,
      }),
    );
  },
};
