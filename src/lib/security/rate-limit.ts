/**
 * Fixed-window rate limiter.
 *
 * The default store is in-memory (per server instance). That is adequate for a
 * single Node server and for development; on serverless/multi-instance deploys,
 * plug a shared store (e.g. Upstash Redis) via setRateLimitStore() — tracked for Phase 7.
 * Supabase Auth applies its own server-side limits in addition to this one.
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

let store: RateLimitStore = new MemoryStore();

export function setRateLimitStore(next: RateLimitStore) {
  store = next;
}

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterMs: number };

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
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
