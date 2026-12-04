import { z } from "zod";

/*
 * Client-safe tool catalogue: ids, input schemas and form shape. Prompts live
 * server-side in prompts.ts. Inputs are validated with these schemas on the server.
 */
export const MAX_TEXT = 30_000;
/** Shortest text worth summarising, proofreading or mining for keywords. Translation accepts any non-empty text. */
export const MIN_TEXT = 20;

const text = (max = MAX_TEXT, min = MIN_TEXT) => z.string().trim().min(min).max(max);
const short = (max = 500) => z.string().trim().min(3).max(max);
export const outputLanguage = z.enum(["ar", "en"]);
const level = z.enum(["bachelor", "master", "phd", "other"]);

export const AI_TOOL_SCHEMAS = {
  summarize: z.object({ text: text(), length: z.enum(["short", "medium", "detailed"]), language: outputLanguage }),
  research_questions: z.object({ topic: short(), field: short(200), level, language: outputLanguage }),
  gap_explorer: z.object({ topic: short(300), language: outputLanguage }),
  translate: z
    .object({ text: text(MAX_TEXT, 1), from: z.enum(["ar", "en", "ku"]), to: z.enum(["ar", "en", "ku"]) })
    .refine((v) => v.from !== v.to, { path: ["to"], message: "same" }),
  proofread: z.object({ text: text(), language: z.enum(["ar", "en"]) }),
  keywords: z.object({ text: text(8000), language: outputLanguage }),
  literature_review: z.object({
    projectId: z.union([z.uuid(), z.literal("")]),
    focus: z.string().trim().max(500),
    language: outputLanguage,
  }),
  methodology: z.object({
    topic: short(),
    objective: z.string().trim().max(2000),
    constraints: z.string().trim().max(1000),
    language: outputLanguage,
  }),
  outline: z.object({
    title: short(300),
    kind: z.enum(["thesis", "paper", "report", "proposal"]),
    level,
    language: outputLanguage,
  }),
} as const;

export type AIToolId = keyof typeof AI_TOOL_SCHEMAS;
export const AI_TOOL_IDS = Object.keys(AI_TOOL_SCHEMAS) as AIToolId[];
/** Tools grounded in real scholarly records (sources shown with the answer). */
export const GROUNDED_TOOLS: readonly AIToolId[] = ["gap_explorer", "literature_review"];

export function isAIToolId(v: string): v is AIToolId {
  return v in AI_TOOL_SCHEMAS;
}

export const documentQuestionSchema = z.object({ documentId: z.uuid(), question: z.string().trim().min(3).max(2000) });
export const referenceCheckSchema = z.object({ text: z.string().trim().min(10).max(20_000) });
