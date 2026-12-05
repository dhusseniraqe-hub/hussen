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
  // Keys pasted into hosting dashboards often carry surrounding spaces, quotes or a newline.
  const apiKey = cleanKey(process.env.ANTHROPIC_API_KEY);
  const provider = process.env.AI_PROVIDER?.trim() || (apiKey ? "claude" : "");
  if (provider === "claude" && apiKey) {
    return { mode: "claude", apiKey, model: process.env.AI_MODEL?.trim() || DEFAULT_MODEL };
  }
  if (provider === "test" && (process.env.NODE_ENV !== "production" || localStackRun())) {
    return { mode: "test", model: "test-echo" };
  }
  return { mode: "disabled" };
}

export function cleanKey(raw: string | undefined): string {
  return (raw ?? "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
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

/**
 * What the owner may see about the configured key to confirm WHICH key the deployment
 * uses: its start, last 4 characters and length — never the key itself.
 */
export function keyFingerprint(): string | null {
  const key = cleanKey(process.env.ANTHROPIC_API_KEY);
  if (!key) return null;
  return key.length < 16 ? `(${key.length})` : `${key.slice(0, 10)}…${key.slice(-4)} (${key.length})`;
}
