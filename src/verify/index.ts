/**
 * The thin verification loop: compile human acceptance criteria into checkable
 * cases (`compileCases`), then score a target against them (`runGradient`) to get
 * a progress gradient. See docs/verification.md for the why.
 */

export {
  type TestCase,
  type CompileOptions,
  type CompileOutcome,
  casesSchema,
  compileCases,
} from "./cases.ts";
export {
  type CompareFn,
  type Target,
  type CaseRun,
  type Gradient,
  type GradientOptions,
  exactCompare,
  runGradient,
} from "./gradient.ts";
