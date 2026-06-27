/** Role registry. */

import { executor } from "./executor.ts";
import { researcher } from "./researcher.ts";
import { writer } from "./writer.ts";
import { judge } from "./judge.ts";
import type { Role } from "./role.ts";

export { executor, researcher, writer, judge };
export { type Role, cloneFromRole } from "./role.ts";

export const roles = { executor, researcher, writer, judge } as const satisfies Record<string, Role>;

export type RoleName = keyof typeof roles;
