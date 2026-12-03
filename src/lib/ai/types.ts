/*
 * Provider-neutral AI contract. Every adapter (Claude first; others can be added)
 * implements AIProvider. Callers never talk to a vendor SDK directly.
 */

export type AIEffort = "low" | "medium" | "high";

/** A retrieved passage the model may cite (RAG chunk, search result, saved reference). */
export type AISource = {
  /** Stable id the caller maps citations back to (e.g. chunk id). */
  id: string;
  title: string;
  text: string;
};

export type AIRequest = {
  system: string;
  prompt: string;
  sources?: AISource[];
  maxTokens: number;
  effort: AIEffort;
};

export type AICitation = { sourceId: string; citedText: string };

export type AIUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type AIResponse = {
  text: string;
  citations: AICitation[];
  usage: AIUsage;
  model: string;
  requestId: string | null;
  /** "refusal" and "max_tokens" are surfaced to the user, not hidden. */
  stopReason: "end" | "max_tokens" | "refusal" | "other";
};

export interface AIProvider {
  readonly id: string;
  readonly model: string;
  /** true only for the declared test adapter — the UI labels every answer. */
  readonly testMode: boolean;
  complete(req: AIRequest, signal?: AbortSignal): Promise<AIResponse>;
}

export class AIProviderError extends Error {
  constructor(
    readonly code: "auth" | "rate_limited" | "overloaded" | "bad_request" | "network" | "unknown",
    message?: string,
  ) {
    super(message ?? code);
  }
}
