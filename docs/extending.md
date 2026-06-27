# Extending Itachi

How to add the four things you'll add most often. All are small and follow an
existing example.

## Add a role

A role is a reusable clone profile: model + tool scope + system prompt (+ an
optional default schema). See `src/roles/executor.ts` for the template.

1. Create `src/roles/<name>.ts` exporting a `Role`:
   ```ts
   import type { Role } from "./role.ts";
   import { ROLE_MODELS } from "../config/models.ts";

   export const reviewer: Role = {
     name: "reviewer",
     model: "sonnet",            // cheap for grunt, opus for judgment
     tools: ["Read", "Grep"],     // minimal scope (principle #2)
     systemPrompt: "You are a review clone. …",
   };
   ```
2. Register it in `src/roles/index.ts` (export + add to the `roles` registry).
3. If it has a fixed output shape, add a schema in `src/memory/schemas.ts` and
   set it as the role's `defaultSchema`.

## Add a pattern

A pattern turns a goal into `CloneSpec[]`. See `src/patterns/map-items.ts`.

1. Create `src/patterns/<name>.ts`:
   ```ts
   import type { Pattern } from "../core/orchestrator.ts";
   import { cloneFromRole } from "../roles/role.ts";
   import { jobKey } from "../memory/keys.ts";

   export const myPattern: Pattern<MyGoal> = {
     name: "my-pattern",
     decompose(goal) {
       return goal.units.map((u, i) =>
         cloneFromRole(goal.role, {
           key: jobKey(goal.job, goal.role.name, i),   // keys declared up front
           prompt: goal.promptFor(u, i),
         }),
       );
     },
   };
   ```
2. Export it from `src/patterns/index.ts`.
3. Keep each clone to **one unit of work** (principle #1) and ensure units are
   genuinely independent — overlapping writes are the classic parallel bug.

## Add a schema

Author a plain JSON-Schema literal in `src/memory/schemas.ts` plus a matching
TypeScript `interface`. The CLI enforces it via `--json-schema`, so the
orchestrator can trust every `ok` payload's shape.

## Add an example

1. `examples/NN-name/run.ts` — gate anything that spends tokens behind
   `process.env.ITACHI_E2E`. Copy `examples/01-parallel-file-summary/run.ts`.
2. Add a `README.md` describing the shape (decompose → fan-out → merge).
3. Optionally add an `npm run example:<name>` script in `package.json`.

## Testing your addition

Unit tests must not spend tokens. Inject a stub `runFn` into `runJob` (or call
`runPool` directly) so the CLI is never spawned — see `test/orchestrator.test.ts`
and `test/scheduler.test.ts`. For runner changes, test `buildArgs` and
`interpretOutput` directly (both are exported and pure) — see `test/runner.test.ts`.

Run: `npm test`.
