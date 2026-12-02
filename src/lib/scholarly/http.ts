import type { ProviderId } from "./types";

export class ProviderHttpError extends Error {
  constructor(
    public provider: ProviderId | "unpaywall",
    public kind: "rate_limited" | "unavailable" | "bad_response",
  ) {
    super(`${provider}:${kind}`);
  }
}

const USER_AGENT = `BAHITH/1.0 (academic search${process.env.SCHOLARLY_CONTACT_EMAIL ? `; mailto:${process.env.SCHOLARLY_CONTACT_EMAIL}` : ""})`;

/** Minimum spacing between requests per provider (politeness limits). */
const MIN_INTERVAL_MS: Record<string, number> = {
  openalex: 120,
  crossref: 200,
  semanticscholar: process.env.SEMANTIC_SCHOLAR_API_KEY ? 1100 : 3000,
  pubmed: process.env.NCBI_API_KEY ? 110 : 350,
  unpaywall: 100,
};
const nextSlot = new Map<string, number>();

async function throttle(provider: string) {
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(provider) ?? 0);
  nextSlot.set(provider, slot + (MIN_INTERVAL_MS[provider] ?? 200));
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
}

/** Tiny per-instance LRU in front of Next's shared data cache. */
const memo = new Map<string, { at: number; value: unknown }>();
const MEMO_TTL = 10 * 60_000;
const MEMO_MAX = 300;

export type FetchOpts = {
  headers?: Record<string, string>;
  timeoutMs?: number;
  revalidateSeconds?: number;
  text?: boolean;
};

/**
 * GET with timeout, politeness throttle, one retry on 429/5xx, typed errors and caching
 * (per-instance memo + Next.js data cache via `next.revalidate`).
 */
export async function getJson<T>(provider: ProviderId | "unpaywall", url: string, opts: FetchOpts = {}): Promise<T> {
  const hit = memo.get(url);
  if (hit && Date.now() - hit.at < MEMO_TTL) return hit.value as T;

  for (let attempt = 0; attempt < 2; attempt++) {
    await throttle(provider);
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: opts.text ? "text/plain" : "application/json", "User-Agent": USER_AGENT, ...opts.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 9000),
        next: { revalidate: opts.revalidateSeconds ?? 60 * 60 * 24 },
      } as RequestInit);
    } catch {
      if (attempt === 0) continue;
      throw new ProviderHttpError(provider, "unavailable");
    }
    if (res.status === 404) throw new ProviderHttpError(provider, "bad_response");
    if (res.status === 429 || res.status >= 500) {
      if (attempt === 0) {
        const retryAfter = Math.min(Number(res.headers.get("retry-after")) || 1, 3);
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        continue;
      }
      throw new ProviderHttpError(provider, res.status === 429 ? "rate_limited" : "unavailable");
    }
    if (!res.ok) throw new ProviderHttpError(provider, "bad_response");
    let value: T;
    try {
      value = (await res.json()) as T;
    } catch {
      throw new ProviderHttpError(provider, "bad_response");
    }
    if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value!);
    memo.set(url, { at: Date.now(), value });
    return value;
  }
  throw new ProviderHttpError(provider, "unavailable");
}
