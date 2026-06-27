/**
 * Shared output schemas — the contracts clones must satisfy. Passed verbatim to
 * the CLI's `--json-schema`, which enforces them, so the orchestrator can trust
 * the shape of every `ok` payload.
 */

export const summarySchema = {
  type: "object",
  properties: {
    path: { type: "string" },
    summary: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" } },
  },
  required: ["path", "summary"],
  additionalProperties: false,
} as const;

export interface Summary {
  path: string;
  summary: string;
  keyPoints?: string[];
}

export const findingsSchema = {
  type: "object",
  properties: {
    question: { type: "string" },
    answer: { type: "string" },
    sources: { type: "array", items: { type: "string" } },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
  },
  required: ["question", "answer"],
  additionalProperties: false,
} as const;

export interface Findings {
  question: string;
  answer: string;
  sources?: string[];
  confidence?: "low" | "medium" | "high";
}

export const digestSchema = {
  type: "object",
  properties: {
    headline: { type: "string" },
    ranked: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          why: { type: "string" },
        },
        required: ["path", "why"],
        additionalProperties: false,
      },
    },
  },
  required: ["headline", "ranked"],
  additionalProperties: false,
} as const;

export interface Digest {
  headline: string;
  ranked: { path: string; why: string }[];
}
