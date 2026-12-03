import type { AIProvider, AIResponse } from "../types";

/**
 * DECLARED TEST ADAPTER — no model is called.
 * Enabled only with AI_PROVIDER=test outside production. It returns a fixed,
 * clearly labelled reply that quotes the first supplied source verbatim, so the
 * whole pipeline (quota → call → citations → ledger → UI) can be exercised.
 * It never produces scholarly content.
 */
export function createTestProvider(): AIProvider {
  return {
    id: "test",
    model: "test-echo",
    testMode: true,
    async complete(req): Promise<AIResponse> {
      const first = req.sources?.[0];
      const excerpt = first ? first.text.slice(0, 160) : "";
      const text = [
        "[TEST MODE — no AI model was called]",
        `Request length: ${req.prompt.length} characters. Sources supplied: ${req.sources?.length ?? 0}.`,
        excerpt ? `First source excerpt: "${excerpt}"` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        text,
        citations: first ? [{ sourceId: first.id, citedText: excerpt }] : [],
        usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        model: "test-echo",
        requestId: null,
        stopReason: "end",
      };
    },
  };
}
