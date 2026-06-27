/**
 * map-items — the embarrassingly-parallel pattern: one clone per item.
 *
 * The canonical fan-out. Given a list of items and a role, it produces one
 * clone per item, each owning exactly that item (principle #1).
 */

import type { Pattern } from "../core/orchestrator.ts";
import type { CloneSpec } from "../core/clone.ts";
import { type Role, cloneFromRole } from "../roles/role.ts";
import { jobKey } from "../memory/keys.ts";

export interface MapItemsGoal<I> {
  /** Job namespace for keys. */
  job: string;
  items: I[];
  role: Role;
  /** Build the unit-of-work prompt for one item. */
  promptFor: (item: I, index: number) => string;
  /** Output schema for each clone (defaults to the role's). */
  schema?: Record<string, unknown>;
  /** Extra per-clone overrides (e.g. addDirs, timeoutMs). */
  cloneOverrides?: Partial<CloneSpec>;
}

export const mapItems: Pattern<MapItemsGoal<unknown>> = {
  name: "map-items",
  decompose(goal) {
    return goal.items.map((item, i) =>
      cloneFromRole(goal.role, {
        key: jobKey(goal.job, goal.role.name, i),
        prompt: goal.promptFor(item, i),
        outputSchema: goal.schema ?? goal.role.defaultSchema,
        ...goal.cloneOverrides,
      }),
    );
  },
};
