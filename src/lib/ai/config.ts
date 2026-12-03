import "server-only";

export const DEFAULT_MODEL = "claude-opus-5-5";

export type AIConfig =
  { mode: "claude"; apiKey: string; model: string } | { mode: "test"; model: "test-echo" } | { mode: "disabled" };

/**
 * AI_PROVIDER=claude + ANTHROPIC_API_KEY → real Claude calls.
 * AI_PROVIDER=test (never in production builds) → declared test adapter, every answer labelled.
 * Anything else → AI tools are shown as "not configured" and make no calls.
 */
export function aiConfig(): AIConfig {
  const provider = process.env.AI_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "claude" : "");
  if (provider === "claude" && process.env.ANTHROPIC_API_KEY) {
    return { mode: "claude", apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.AI_MODEL || DEFAULT_MODEL };
  }
  if (provider === "test" && (process.env.NODE_ENV !== "production" || localStackRun())) {
    return { mode: "test", model: "test-echo" };
  }
  return { mode: "disabled" };
}

/**
 * The full-stack E2E suite runs a production build against a LOCAL Supabase.
 * Only then may the test adapter run in a production build: a real deployment
 * never points at a loopback Supabase URL.
 */
function localStackRun(): boolean {
  if (process.env.BAHITH_E2E_STACK !== "1") return false;
  try {
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
    return host === "127.0.0.1" || host === "localhost";
  } catch {
    return false;
  }
}
