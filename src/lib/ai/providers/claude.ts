import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AIProviderError, type AIProvider, type AIRequest, type AIResponse } from "../types";

/**
 * Claude adapter (Anthropic Messages API via the official SDK).
 * - Sources are sent as `search_result` blocks with citations enabled, so every
 *   citation in the answer points to a passage we supplied (no invented sources).
 * - Server-side refusal fallback is enabled ("default" routing).
 * - The stable system prompt is cached.
 */
export function createClaudeProvider(opts: { apiKey: string; model: string; fetch?: typeof fetch }): AIProvider {
  const client = new Anthropic({
    apiKey: opts.apiKey,
    // Explicit: never inherit a base URL from the host environment.
    baseURL: "https://api.anthropic.com",
    maxRetries: 2,
    timeout: 120_000,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });

  return {
    id: "claude",
    model: opts.model,
    testMode: false,
    async complete(req: AIRequest, signal?: AbortSignal): Promise<AIResponse> {
      const content: Anthropic.Beta.BetaContentBlockParam[] = (req.sources ?? []).map((s) => ({
        type: "search_result" as const,
        source: s.id,
        title: s.title,
        content: [{ type: "text" as const, text: s.text }],
        citations: { enabled: true },
      }));
      content.push({ type: "text", text: req.prompt });

      let message: Anthropic.Beta.BetaMessage;
      try {
        message = await client.beta.messages
          .stream(
            {
              model: opts.model,
              max_tokens: req.maxTokens,
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default",
              output_config: { effort: req.effort },
              system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
              messages: [{ role: "user", content }],
            },
            { signal },
          )
          .finalMessage();
      } catch (err) {
        throw mapError(err);
      }

      let text = "";
      const citations: AIResponse["citations"] = [];
      for (const block of message.content) {
        if (block.type !== "text") continue;
        text += block.text;
        for (const c of block.citations ?? []) {
          if (c.type === "search_result_location") citations.push({ sourceId: c.source, citedText: c.cited_text });
        }
      }
      const u = message.usage;
      return {
        text: text.trim(),
        citations,
        model: message.model,
        requestId: message.id ?? null,
        stopReason:
          message.stop_reason === "end_turn"
            ? "end"
            : message.stop_reason === "max_tokens"
              ? "max_tokens"
              : message.stop_reason === "refusal"
                ? "refusal"
                : "other",
        usage: {
          inputTokens: u.input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}

function mapError(err: unknown): AIProviderError {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AIProviderError("auth");
  }
  if (err instanceof Anthropic.RateLimitError) return new AIProviderError("rate_limited");
  if (err instanceof Anthropic.BadRequestError) return new AIProviderError("bad_request", err.message);
  if (err instanceof Anthropic.InternalServerError) return new AIProviderError("overloaded");
  if (err instanceof Anthropic.APIConnectionError) return new AIProviderError("network");
  if (err instanceof Anthropic.APIError) return new AIProviderError(err.status === 529 ? "overloaded" : "unknown");
  return new AIProviderError("unknown");
}

export type ConnectionCheck =
  { ok: true; model: string } | { ok: false; status: number | null; type: string; message: string };

/**
 * Cheap connectivity/authorisation probe for the admin settings page: retrieves the
 * configured model's metadata (no tokens are generated or billed). Returns the
 * provider's own error type and message so the owner can see the exact cause
 * (invalid key, no credit, no access to the model…). Never returns the key.
 */
export async function checkClaudeConnection(opts: {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}): Promise<ConnectionCheck> {
  const client = new Anthropic({
    apiKey: opts.apiKey,
    baseURL: "https://api.anthropic.com",
    maxRetries: 0,
    timeout: 15_000,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
  try {
    const info = await client.models.retrieve(opts.model);
    return { ok: true, model: info.id };
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      const body = err.error as { error?: { type?: string; message?: string } } | undefined;
      const message = String(body?.error?.message ?? err.message ?? "")
        .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[key]")
        .slice(0, 300);
      return { ok: false, status: err.status ?? null, type: body?.error?.type ?? err.constructor.name, message };
    }
    return { ok: false, status: null, type: "network", message: (err as Error).message.slice(0, 300) };
  }
}
