import type { AIUsage } from "./types";

/**
 * USD per million tokens (Anthropic first-party list prices, checked 2026-12).
 * Cache writes (5-minute TTL) bill at 1.25× input, cache reads at the listed rate.
 * Unknown models are recorded with cost 0 and the raw token counts, never guessed.
 */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

export function knownModel(model: string): boolean {
  return model in PRICES;
}

export function costUsd(model: string, u: AIUsage): number {
  const p = PRICES[model];
  if (!p) return 0;
  const usd =
    (u.inputTokens * p.input +
      u.cacheWriteTokens * p.input * 1.25 +
      u.cacheReadTokens * p.cacheRead +
      u.outputTokens * p.output) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
