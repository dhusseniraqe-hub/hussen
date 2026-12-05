import { expect, test } from "@playwright/test";

test.describe("public pages", () => {
  test("landing renders in Arabic RTL by default", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("شريكك الأكاديمي");
    await expect(page.getByRole("link", { name: "أنشئ حسابًا مجانيًا" })).toHaveAttribute("href", "/register");
  });

  test("language switch to English flips to LTR and persists", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "اللغة" }).click();
    await page.getByRole("menuitemradio", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your academic partner");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("Accept-Language English is honoured when no cookie is set", async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "en-US" });
    const page = await ctx.newPage();
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await ctx.close();
  });

  test("unknown routes show the 404 page", async ({ page }) => {
    const res = await page.goto("/this-does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "الصفحة غير موجودة" })).toBeVisible();
  });

  test("PWA manifest is served", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const manifest = await res.json();
    expect(manifest.dir).toBe("rtl");
    expect(manifest.icons.length).toBeGreaterThan(1);
  });
});

test.describe("security", () => {
  test("security headers are present", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("CSP uses a fresh nonce per request and no inline scripts run without it", async ({ page, request }) => {
    const a = (await request.get("/login")).headers()["content-security-policy"] ?? "";
    const b = (await request.get("/login")).headers()["content-security-policy"] ?? "";
    const nonceOf = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonceOf(a)).toBeTruthy();
    expect(nonceOf(a)).not.toBe(nonceOf(b));
    expect(/script-src[^;]*unsafe-inline/.test(a)).toBe(false);

    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    for (const path of ["/", "/login", "/register"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(violations).toEqual([]);
    // every inline script carries the nonce
    const unnonced = await page.evaluate(
      () => [...document.querySelectorAll("script:not([src])")].filter((s) => !(s as HTMLScriptElement).nonce).length,
    );
    expect(unnonced).toBe(0);
  });

  for (const path of [
    "/admin",
    "/admin/users",
    "/admin/settings",
    "/admin/customers",
    "/admin/customers/new",
    "/admin/orders",
    "/admin/orders/new",
    "/admin/services",
    "/admin/employees",
    "/admin/tasks",
    "/admin/invoices",
    "/admin/payments",
    "/admin/expenses",
    "/admin/documents",
    "/admin/calendar",
    "/admin/reports",
    "/admin/import",
    "/admin/notifications",
    "/portal",
    "/portal/services",
    "/portal/request",
    "/portal/orders",
    "/portal/invoices",
    "/portal/notifications",
    "/portal/help",
    "/portal/research",
    "/portal/references",
    "/portal/workspace",
    "/portal/ai",
    "/portal/ai/tools/summarize",
    "/portal/ai/documents",
    "/portal/ai/references-check",
    "/portal/plans",
    "/admin/subscriptions",
    "/admin/research",
    "/admin/library",
    "/admin/library/new",
    "/admin/ready-research",
    "/admin/ready-research/new",
    "/portal/ready-research",
    "/auth/mfa",
  ]) {
    test(`anonymous access to ${path} redirects to login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path).replace(/%/g, "%")}`));
    });
  }

  for (const path of [
    "/admin/reports/export?tab=finance&format=xlsx",
    "/admin/import/template?entity=customers",
    "/admin/documents/download/00000000-0000-4000-8000-000000000000",
  ]) {
    test(`anonymous file endpoint ${path.split("?")[0]} never serves data`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([302, 303, 307, 308, 401, 403]).toContain(res.status());
      expect(res.headers()["content-type"] ?? "").not.toContain("spreadsheet");
    });
  }

  test("payment webhooks reject unknown providers and the sandbox is off in production builds", async ({ request }) => {
    expect((await request.post("/api/payments/webhook/unknown", { data: "{}" })).status()).toBe(404);
    const sandbox = await request.post("/api/payments/webhook/sandbox", {
      data: JSON.stringify({ id: "evt_1", reference: "SBX-x", status: "confirmed" }),
      headers: { "x-bahith-signature": "deadbeef" },
    });
    expect(sandbox.status()).toBe(404);
  });

  test("health endpoint reports status without details; cron jobs need the cron secret", async ({ request }) => {
    const health = await request.get("/api/health");
    expect([200, 503]).toContain(health.status());
    const body = await health.json();
    const keys = Object.keys(body)
      .filter((k) => k !== "reason")
      .sort();
    expect(keys).toEqual(["database", "status", "time"]);
    if ("reason" in body) expect(body.reason).toMatch(/^[a-z0-9_:A-Z]{1,40}$/);
    expect(health.headers()["cache-control"]).toContain("no-store");
    expect((await request.get("/api/cron/expire-subscriptions")).status()).toBe(401);
    const forged = await request.get("/api/cron/expire-subscriptions", { headers: { authorization: "Bearer guess" } });
    expect(forged.status()).toBe(401);
    expect((await request.get("/api/cron/drop-everything")).status()).toBe(404);
  });

  test("reference export requires a session", async ({ request }) => {
    const res = await request.get("/api/references/export?format=bibtex", { maxRedirects: 0 });
    expect(res.status()).toBe(403);
  });

  test("anonymous portal file downloads redirect to login", async ({ request }) => {
    const res = await request.get("/portal/files/00000000-0000-4000-8000-000000000000", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
  });

  test("ready-made research catalogue is public; its downloads need a session", async ({ page, request }) => {
    await page.goto("/ready-research");
    await expect(page.getByRole("heading", { level: 1, name: "البحوث الجاهزة" })).toBeVisible();
    await expect(page.getByText("تنبيه النزاهة الأكاديمية")).toBeVisible();
    const res = await request.get("/portal/ready-research/00000000-0000-4000-8000-000000000000/download", {
      maxRedirects: 0,
    });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect((await request.get("/ready-research/not-a-uuid")).status()).toBe(404);
  });

  test("cross-site POST to sign-out is rejected (CSRF)", async ({ request }) => {
    const res = await request.post("/auth/signout", { headers: { origin: "https://evil.example" }, maxRedirects: 0 });
    expect(res.status()).toBe(403);
  });

  test("open redirect via ?next is neutralised", async ({ page }) => {
    await page.goto("/auth/callback?next=https://evil.example");
    await expect(page).toHaveURL(/\/login\?error=linkInvalid/);
  });
});

test.describe("auth forms", () => {
  test("login validates on the client before contacting the server", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(
      page.getByText("أدخل بريدًا إلكترونيًا صحيحًا").or(page.getByText("هذا الحقل مطلوب")).first(),
    ).toBeVisible();
    await expect(page.getByLabel("البريد الإلكتروني")).toHaveAttribute("aria-invalid", "true");
  });

  test("register enforces password rules and matching", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("الاسم الكامل").fill("علي حسن");
    await page.getByLabel("البريد الإلكتروني").fill("ali@example.com");
    await page.getByLabel("كلمة المرور", { exact: true }).fill("abc");
    await page.getByLabel("تأكيد كلمة المرور").fill("xyz");
    await page.getByRole("button", { name: "إنشاء الحساب" }).click();
    await expect(page.getByText("كلمة المرور يجب أن تكون 8 أحرف على الأقل").last()).toBeVisible();
    await expect(page.getByText("كلمتا المرور غير متطابقتين")).toBeVisible();
  });

  test("register lets the user choose student or researcher only", async ({ page }) => {
    await page.goto("/register");
    const radios = page.locator('input[type="radio"][name="accountType"]');
    await expect(radios).toHaveCount(2);
    await expect(radios.nth(0)).toHaveValue("student");
    await expect(radios.nth(1)).toHaveValue("researcher");
  });

  test("login with an unreachable auth server fails gracefully", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("البريد الإلكتروني").fill("someone@example.com");
    await page.getByLabel("كلمة المرور").fill("whatever123");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
