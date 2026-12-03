import { expect, test } from "@playwright/test";
import { STACK_CRON_SECRET } from "../../playwright.stack.config";

test("health reports the database as reachable", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: "ok", database: "ok" });
});

test("scheduled jobs run with the cron secret only", async ({ request }) => {
  expect((await request.get("/api/cron/expire-quotations")).status()).toBe(401);
  for (const job of ["expire-subscriptions", "expire-quotations"]) {
    const res = await request.get(`/api/cron/${job}`, { headers: { authorization: `Bearer ${STACK_CRON_SECRET}` } });
    expect(res.status(), job).toBe(200);
    expect(await res.json()).toMatchObject({ job, ok: true });
  }
});
