import { describe, expect, it } from "vitest";
import { cronAuthorized, isCronJob } from "@/lib/ops/cron";

describe("cron endpoint authorization", () => {
  const secret = "a-long-cron-secret-value";
  it("accepts only the exact bearer secret", () => {
    expect(cronAuthorized(`Bearer ${secret}`, secret)).toBe(true);
    expect(cronAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
    expect(cronAuthorized(secret, secret)).toBe(false);
    expect(cronAuthorized(null, secret)).toBe(false);
  });
  it("is disabled without a strong configured secret", () => {
    expect(cronAuthorized("Bearer ", undefined)).toBe(false);
    expect(cronAuthorized("Bearer short", "short")).toBe(false);
  });
  it("knows only declared jobs (no prototype keys)", () => {
    expect(isCronJob("expire-subscriptions")).toBe(true);
    expect(isCronJob("toString")).toBe(false);
    expect(isCronJob("__proto__")).toBe(false);
  });
});
