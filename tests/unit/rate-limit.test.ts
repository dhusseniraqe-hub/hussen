import { describe, expect, it } from "vitest";
import { rateLimit } from "@/lib/security/rate-limit";

describe("rateLimit", () => {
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
