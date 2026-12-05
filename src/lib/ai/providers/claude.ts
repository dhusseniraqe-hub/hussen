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

      // Optional API features (server-side refusal fallback, effort, prompt caching).
      // If the API rejects one of them (e.g. a beta not enabled for this account),
      // the request is retried once in its plain form instead of failing the tool.
      const send = (full: boolean) =>
        client.beta.messages
          .stream(
            {
              model: opts.model,
              max_tokens: req.maxTokens,
              ...(full
                ? {
                    betas: ["server-side-fallback-2026-07-01"],
                    fallbacks: "default" as const,
                    output_config: { effort: req.effort },
                  }
                : {}),
              system: full ? [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }] : req.system,
              messages: [{ role: "user", content }],
            },
            { signal },
          )
          .finalMessage();

      let message: Anthropic.Beta.BetaMessage;
      try {
        try {
          message = await send(true);
        } catch (err) {
          if (!isOptionalFeatureRejection(err)) throw err;
          message = await send(false);
        }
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

/** A 400 that names one of the optional request features (not a credit/billing problem). */
export function isOptionalFeatureRejection(err: unknown): boolean {
  if (!(err instanceof Anthropic.BadRequestError)) return false;
  const msg = String(err.message ?? "");
  if (/credit|billing|balance/i.test(msg)) return false;
  return /fallback|beta|output_config|effort|cache_control|extra inputs/i.test(msg);
}

const redact = (s: string) => s.replace(/sk-ant-[A-Za-z0-9_-]+/g, "[key]").slice(0, 300);

function mapError(err: unknown): AIProviderError {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AIProviderError("auth", redact(err.message));
  }
  if (err instanceof Anthropic.RateLimitError) return new AIProviderError("rate_limited", redact(err.message));
  if (err instanceof Anthropic.BadRequestError) return new AIProviderError("bad_request", redact(err.message));
  if (err instanceof Anthropic.InternalServerError) return new AIProviderError("overloaded", redact(err.message));
  if (err instanceof Anthropic.APIConnectionError) return new AIProviderError("network");
  if (err instanceof Anthropic.APIError)
    return new AIProviderError(
      err.status === 529 ? "overloaded" : "unknown",
      redact(`${err.status ?? ""} ${err.message}`),
    );
  return new AIProviderError("unknown");
}

export type ConnectionCheck =
  | { ok: true; model: string }
  | { ok: false; stage: "model" | "generate"; status: number | null; type: string; message: string };

/**
 * Connectivity/authorisation probe for the admin settings page, in two steps:
 *  1. retrieve the configured model's metadata (key accepted, model available);
 *  2. a tiny real generation through the same request path the AI tools use
 *     (a few tokens — negligible cost), so billing/credit problems or a rejected
 *     request parameter show up with the provider's own message.
 * Never returns the key.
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
  let model: string;
  try {
    model = (await client.models.retrieve(opts.model)).id;
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      const body = err.error as { error?: { type?: string; message?: string } } | undefined;
      return {
        ok: false,
        stage: "model",
        status: err.status ?? null,
        type: body?.error?.type ?? err.constructor.name,
        message: redact(String(body?.error?.message ?? err.message ?? "")),
      };
    }
    return { ok: false, stage: "model", status: null, type: "network", message: redact((err as Error).message) };
  }

  try {
    await createClaudeProvider(opts).complete({
      system: "Reply with the single word OK.",
      prompt: "ping",
      maxTokens: 16,
      effort: "low",
    });
  } catch (err) {
    const e = err instanceof AIProviderError ? err : new AIProviderError("unknown", (err as Error).message);
    return { ok: false, stage: "generate", status: null, type: e.code, message: redact(e.message) };
  }
  return { ok: true, model };
}
