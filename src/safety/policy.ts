/**
 * Action policy — classifies a proposed action as auto / approve / deny.
 *
 * Fail closed: anything not provably reversible (not on `autoKinds`) requires
 * human approval. The clone's own `reversible` hint is NEVER trusted to grant
 * `auto` — only the orchestrator's allowlist does.
 */

export interface ActionRequest {
  id: string;
  /** e.g. "fs.write.sandbox", "git.push", "email.send", "shell", "payment". */
  kind: string;
  summary: string;
  params?: Record<string, unknown>;
  /** The clone's self-report. Advisory only — not used to grant `auto`. */
  reversible?: boolean;
}

export type Disposition = "auto" | "approve" | "deny";

export interface ActionPolicy {
  classify(action: ActionRequest): Disposition;
}

export interface DefaultPolicyOptions {
  /** Capability allowlist of kinds. If set, any kind outside it is denied. */
  allowedKinds?: string[];
  /** Reversible kinds executed without human approval. */
  autoKinds?: string[];
}

/** Kinds considered reversible/safe by default. Keep this list conservative. */
export const REVERSIBLE_DEFAULTS = ["noop", "log", "fs.read", "fs.write.sandbox"];

export function defaultPolicy(opts: DefaultPolicyOptions = {}): ActionPolicy {
  const allowed = opts.allowedKinds;
  const auto = new Set(opts.autoKinds ?? REVERSIBLE_DEFAULTS);
  return {
    classify(action) {
      if (allowed && !allowed.includes(action.kind)) return "deny";
      if (auto.has(action.kind)) return "auto";
      return "approve"; // fail closed: unknown / irreversible => human gate
    },
  };
}
