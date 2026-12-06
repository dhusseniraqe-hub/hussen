import "server-only";
import { normalizeSupabaseUrl } from "@/config/env";

/**
 * Fixed-window rate limiter.
 *
 * Store selection (first call):
 *  - `RATE_LIMIT_STORE=database` (default when SUPABASE_SERVICE_ROLE_KEY is set): counters
 *    live in Postgres (`public.rate_limit_hit`, an UNLOGGED table, service role only), so
 *    the limit holds across serverless instances.
 *  - `RATE_LIMIT_STORE=memory`, or no service key: per-instance memory.
 * If the database is unreachable the limiter falls back to memory for that call (fail-open
 * to a still-limited state, never to "unlimited"). Supabase Auth applies its own limits too.
 */
export interface RateLimitStore {
  hit(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>;
}

class MemoryStore implements RateLimitStore {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  async hit(key: string, windowMs: number) {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, fresh);
      if (this.buckets.size > 10_000) this.sweep(now);
      return fresh;
    }
    existing.count += 1;
    return existing;
  }

  private sweep(now: number) {
    for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
  }
}

/** Shared counters in Postgres via PostgREST RPC (service role; never reachable by users). */
export class DatabaseStore implements RateLimitStore {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
    private readonly fallback: RateLimitStore = new MemoryStore(),
    private readonly fetchImpl: typeof fetch = (...a) => fetch(...a),
  ) {}

  async hit(key: string, windowMs: number) {
    try {
      const res = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/rpc/rate_limit_hit`, {
        method: "POST",
        headers: {
          apikey: this.serviceKey,
          // Legacy service_role keys are JWTs and also go in Authorization; new `sb_secret_…`
          // keys must only be sent as `apikey` (the gateway rejects them as a Bearer token).
          ...(this.serviceKey.startsWith("eyJ") ? { authorization: `Bearer ${this.serviceKey}` } : {}),
          "content-type": "application/json",
        },
        body: JSON.stringify({ p_key: key.slice(0, 300), p_window_ms: Math.round(windowMs) }),
        signal: AbortSignal.timeout(2_000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`rate_limit_hit HTTP ${res.status}`);
      const rows = (await res.json()) as { count: number; reset_at: string }[];
      const row = rows[0];
      if (!row) throw new Error("rate_limit_hit returned no row");
      return { count: row.count, resetAt: Date.parse(row.reset_at) };
    } catch (e) {
      console.error("[rate-limit] shared store unavailable, using memory:", (e as Error).message);
      return this.fallback.hit(key, windowMs);
    }
  }
}

function defaultStore(env: NodeJS.ProcessEnv = process.env): RateLimitStore {
  const url = normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const mode = env.RATE_LIMIT_STORE ?? (url && key ? "database" : "memory");
  return mode === "database" && url && key ? new DatabaseStore(url, key) : new MemoryStore();
}

let store: RateLimitStore | null = null;

export function setRateLimitStore(next: RateLimitStore | null) {
  store = next;
}

export { MemoryStore, defaultStore };

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterMs: number };

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  store ??= defaultStore();
  const { count, resetAt } = await store.hit(key, windowMs);
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterMs: Math.max(0, resetAt - Date.now()),
  };
}

export const RATE_LIMITS = {
  login: { limit: 5, windowMs: 60_000 },
  register: { limit: 3, windowMs: 10 * 60_000 },
  passwordReset: { limit: 3, windowMs: 10 * 60_000 },
  mfaVerify: { limit: 6, windowMs: 60_000 },
  search: { limit: 30, windowMs: 60_000 },
  mutation: { limit: 60, windowMs: 60_000 },
  ai: { limit: 10, windowMs: 60_000 },
} as const;
