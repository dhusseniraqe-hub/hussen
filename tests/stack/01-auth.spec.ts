import { expect, test } from "@playwright/test";
import { createStaff, firstLink, latestEmailTo, login, PASSWORD, staffLogin, totp, uniqueEmail } from "./helpers";

test.describe("authentication against real Supabase Auth", () => {
  test("student signs up, cannot log in before confirming, confirms by email and lands in the portal", async ({
    page,
  }) => {
    const email = uniqueEmail("signup");
    await page.goto("/register");
    await page.getByLabel("الاسم الكامل").fill("زينب علي");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByLabel("تأكيد كلمة المرور").fill(PASSWORD);
    await page.getByRole("button", { name: "إنشاء الحساب" }).click();
    await expect(page.getByText("أرسلنا رابط التفعيل إلى بريدك")).toBeVisible();

    await login(page, email, PASSWORD, { expectFailure: true });
    await expect(page.getByText("يرجى تفعيل حسابك")).toBeVisible();

    const link = firstLink(await latestEmailTo(email));
    await page.goto(link);
    await expect(page).toHaveURL(/\/portal/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("زينب");

    // students never reach the admin area
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test("staff must enrol TOTP before the dashboard, then verify on every sign-in", async ({ page, context }) => {
    const mgr = await createStaff("office_manager", "مدير المكتب");
    const secret = await staffLogin(page, mgr.email);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await context.clearCookies();
    await login(page, mgr.email);
    await expect(page).toHaveURL(/\/auth\/mfa/);
    // a wrong code is rejected
    await page.getByLabel("رمز التحقق").fill("000000");
    await page.getByRole("button", { name: "تحقق" }).click();
    await expect(page.getByText("الرمز غير صحيح")).toBeVisible();
    // the real one works (verification, not a new enrolment)
    await expect(page.locator("code")).toHaveCount(0);
    if (Date.now() % 30_000 > 26_000) await page.waitForTimeout(4_500);
    await page.getByLabel("رمز التحقق").fill(totp(secret));
    await page.getByRole("button", { name: "تحقق" }).click();
    await expect(page).toHaveURL(/\/admin/);
  });

  test("password reset by email", async ({ page }) => {
    const email = uniqueEmail("reset");
    await page.goto("/register");
    await page.getByLabel("الاسم الكامل").fill("حسين كاظم");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByLabel("تأكيد كلمة المرور").fill(PASSWORD);
    await page.getByRole("button", { name: "إنشاء الحساب" }).click();
    await page.goto(firstLink(await latestEmailTo(email)));
    await expect(page).toHaveURL(/\/portal/);
    await page.context().clearCookies();

    await page.goto("/forgot-password");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByRole("button").filter({ hasText: /إرسال/ }).click();
    await expect.poll(async () => (await latestEmailTo(email)).subject).not.toMatch(/confirm/i);
    await page.goto(firstLink(await latestEmailTo(email)));
    await expect(page).toHaveURL(/\/reset-password/);
    const fresh = "New-pass-2026x";
    await page.getByLabel("كلمة المرور الجديدة").fill(fresh);
    await page.getByLabel("تأكيد كلمة المرور").fill(fresh);
    await page.getByRole("button", { name: "تحديث كلمة المرور" }).click();
    await expect(page).not.toHaveURL(/\/reset-password/);
    await page.context().clearCookies();
    await login(page, email, PASSWORD, { expectFailure: true }); // the old password no longer works
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /غير صحيح|خاطئ/ })
        .first(),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await login(page, email, fresh);
    await expect(page).toHaveURL(/\/portal/);
  });
});
