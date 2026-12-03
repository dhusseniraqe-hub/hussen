import { describe, expect, it } from "vitest";
import { buildCsp, createNonce } from "@/lib/security/csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("content security policy", () => {
  it("allows scripts only by nonce in production", () => {
    const csp = buildCsp({ nonce: "abc", isDev: false, supabaseUrl: "https://x.supabase.co/rest" });
    const script = directive(csp, "script-src");
    expect(script).toContain("'nonce-abc'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://x.supabase.co wss://x.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("adds eval only in development and ignores malformed Supabase URLs", () => {
    const csp = buildCsp({ nonce: "n", isDev: true, supabaseUrl: "not a url", upgradeInsecure: true });
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
    expect(csp.endsWith("upgrade-insecure-requests")).toBe(true);
  });

  it("generates unpredictable base64 nonces", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(new Set(Array.from({ length: 50 }, createNonce)).size).toBe(50);
  });
});
