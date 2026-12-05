import { describe, expect, it } from "vitest";
import { normalizeSupabaseUrl } from "@/config/env";

describe("normalizeSupabaseUrl", () => {
  it("keeps a bare project URL and strips the Data API path or trailing slashes", () => {
    const base = "https://abc.supabase.co";
    expect(normalizeSupabaseUrl(base)).toBe(base);
    expect(normalizeSupabaseUrl(`${base}/`)).toBe(base);
    expect(normalizeSupabaseUrl(`${base}/rest/v1/`)).toBe(base);
    expect(normalizeSupabaseUrl(` ${base}/rest/v1 `)).toBe(base);
    expect(normalizeSupabaseUrl(undefined)).toBeUndefined();
  });
});
