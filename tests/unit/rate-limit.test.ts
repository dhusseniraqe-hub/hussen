import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseStore, MemoryStore, defaultStore, rateLimit, setRateLimitStore } from "@/lib/security/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => setRateLimitStore(new MemoryStore()));
  it("allows up to the limit then blocks within the window", async () => {
    const key = `t-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await rateLimit(key, 3, 60_000)).allowed);
    expect(results).toEqual([true, true, true, false]);
  });
  it("keys are independent", async () => {
    expect((await rateLimit(`a-${Math.random()}`, 1, 60_000)).allowed).toBe(true);
    expect((await rateLimit(`b-${Math.random()}`, 1, 60_000)).allowed).toBe(true);
  });
});

describe("store selection", () => {
  it("uses the shared database store when the service key is configured, memory otherwise", () => {
    const url = "http://127.0.0.1:54321";
    expect(
      defaultStore({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "k".repeat(40) } as never),
    ).toBeInstanceOf(DatabaseStore);
    expect(defaultStore({ NEXT_PUBLIC_SUPABASE_URL: url } as never)).toBeInstanceOf(MemoryStore);
    expect(
      defaultStore({
        NEXT_PUBLIC_SUPABASE_URL: url,
        SUPABASE_SERVICE_ROLE_KEY: "k".repeat(40),
        RATE_LIMIT_STORE: "memory",
      } as never),
    ).toBeInstanceOf(MemoryStore);
  });
});

describe("DatabaseStore", () => {
  it("calls the service-role RPC and returns its shared count", async () => {
    const reset = new Date(Date.now() + 30_000).toISOString();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ count: 4, reset_at: reset }]), { status: 200 }));
    const s = new DatabaseStore("https://x.supabase.co/", "service-key", new MemoryStore(), fetchMock as never);
    setRateLimitStore(s);
    const r = await rateLimit("login:1.1.1.1:a@b.c", 5, 60_000);
    expect(r).toMatchObject({ allowed: true, remaining: 1 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/rate_limit_hit");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer service-key");
    expect(JSON.parse(init.body as string)).toEqual({ p_key: "login:1.1.1.1:a@b.c", p_window_ms: 60_000 });
  });

  it("falls back to a (still limiting) memory store when the database is unreachable", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = new DatabaseStore("https://x.supabase.co", "k", new MemoryStore(), (async () => {
      throw new TypeError("fetch failed");
    }) as never);
    setRateLimitStore(s);
    const key = `down-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 3; i++) results.push((await rateLimit(key, 2, 60_000)).allowed);
    expect(results).toEqual([true, true, false]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
