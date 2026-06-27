/**
 * fan-out-research — one researcher clone per question.
 *
 * A specialization of map-items pinned to the researcher role and the findings
 * schema. Hand it a list of questions; get one investigation per question.
 */

import type { Pattern } from "../core/orchestrator.ts";
import type { CloneSpec } from "../core/clone.ts";
import { cloneFromRole } from "../roles/role.ts";
import { researcher } from "../roles/researcher.ts";
import { jobKey } from "../memory/keys.ts";

export interface FanOutResearchGoal {
  job: string;
  questions: string[];
  /** Optional shared context prepended to every question prompt. */
  context?: string;
  cloneOverrides?: Partial<CloneSpec>;
}

export const fanOutResearch: Pattern<FanOutResearchGoal> = {
  name: "fan-out-research",
  decompose(goal) {
    return goal.questions.map((question, i) => {
      const prompt = goal.context
        ? `Context:\n${goal.context}\n\nQuestion: ${question}`
        : `Question: ${question}`;
      return cloneFromRole(researcher, {
        key: jobKey(goal.job, researcher.name, i),
        prompt,
        ...goal.cloneOverrides,
      });
    });
  },
};
