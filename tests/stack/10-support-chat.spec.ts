import { expect, test } from "@playwright/test";
import { createAccount, createStaff, pageAs, staffLogin } from "./helpers";

const RUN = Date.now().toString(36);

test("office contact channels appear on the services pages and in the always-visible support button", async ({
  browser,
  page,
}) => {
  const mgr = await createStaff("office_manager", "مدير التواصل");
  await staffLogin(page, mgr.email);
  await page.goto("/admin/settings");
  await page.getByLabel("رقم واتساب").fill("123");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText(/رقم واتساب غير صحيح/)).toBeVisible();
  await page.getByLabel("رقم واتساب").fill("07701234567");
  await page.getByLabel("معرّف تيليجرام").fill("@bahith_iq");
  await page.getByLabel("بريد المكتب").fill("support@bahith.test");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم الحفظ").first()).toBeVisible();

  // a visitor (not signed in) sees the channels and can open the floating panel
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/");
  const card = visitor.getByRole("region", { name: "تواصل معنا" });
  await expect(card.getByRole("link", { name: "واتساب" })).toHaveAttribute("href", "https://wa.me/9647701234567");
  await expect(card.getByRole("link", { name: "تيليجرام" })).toHaveAttribute("href", "https://t.me/bahith_iq");
  await expect(card.getByRole("link", { name: "البريد الإلكتروني" })).toHaveAttribute(
    "href",
    "mailto:support@bahith.test",
  );
  await visitor.getByRole("button", { name: "تواصل مع فريق بحث" }).click();
  const panel = visitor.getByRole("dialog", { name: "تحدث مع فريق بحث" });
  await expect(panel.getByRole("link", { name: "سجّل الدخول لبدء محادثة مباشرة" })).toHaveAttribute(
    "href",
    /\/login\?next=%2Fportal%2Fsupport/,
  );
  await expect(panel.getByRole("link", { name: "واتساب" })).toBeVisible();
});

test("a student chats with the team from the floating button; staff answer from the support inbox, live", async ({
  browser,
}) => {
  const student = await createAccount("support", `سارة الباحثة ${RUN}`);
  const sp = await pageAs(browser, student.email);
  await sp.goto("/portal/services");
  await expect(sp.getByRole("region", { name: "تواصل معنا" })).toBeVisible();

  await sp.getByRole("button", { name: "تواصل مع فريق بحث" }).click();
  const panel = sp.getByRole("dialog", { name: "تحدث مع فريق بحث" });
  await expect(panel.getByText("لا توجد رسائل بعد.", { exact: false })).toBeVisible();
  await panel.getByPlaceholder("اكتب رسالتك…").fill("مرحبًا، أريد الاستفسار عن خدمة التدقيق اللغوي");
  await panel.getByRole("button", { name: "إرسال" }).click();
  await expect(panel.getByText("مرحبًا، أريد الاستفسار عن خدمة التدقيق اللغوي")).toBeVisible();

  const agent = await createStaff("employee", "موظف الدعم");
  const ap = await (await browser.newContext()).newPage();
  await staffLogin(ap, agent.email);
  // header icon shows the waiting conversation and leads to the inbox
  await ap.goto("/admin");
  await ap.getByRole("link", { name: /محادثات الدعم — \d+ محادثة بانتظار الرد/ }).click();
  await expect(ap).toHaveURL(/\/admin\/support$/);
  await ap.getByRole("link", { name: new RegExp(`سارة الباحثة ${RUN}`) }).click();
  await expect(ap).toHaveURL(/\/admin\/support\/[0-9a-f-]{36}$/);
  const staffLog = ap.getByRole("log");
  await expect(staffLog.getByText("مرحبًا، أريد الاستفسار عن خدمة التدقيق اللغوي")).toBeVisible();
  await expect(ap.getByText("مباشر").first()).toBeVisible();
  await expect(panel.getByText("مباشر", { exact: true })).toBeVisible();
  await ap.waitForLoadState("networkidle");

  await ap.getByPlaceholder("اكتب رسالتك…").fill("أهلًا سارة، الخدمة متاحة وسنرسل لك التفاصيل.");
  await ap.getByRole("button", { name: "إرسال", exact: true }).click();
  // reaches the student's open panel without a reload, labelled as the team
  await expect(panel.getByText("أهلًا سارة، الخدمة متاحة وسنرسل لك التفاصيل.")).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText("موظف الدعم · فريق بحث")).toBeVisible();

  // student → staff, live
  await panel.getByPlaceholder("اكتب رسالتك…").fill("شكرًا لكم");
  await panel.getByRole("button", { name: "إرسال" }).click();
  await expect(staffLog.getByText("شكرًا لكم")).toBeVisible({ timeout: 20_000 });

  // resolve, and the full page keeps the history
  await ap.getByRole("button", { name: "تعليم كمحلولة" }).click();
  await expect(ap.getByText(/المحادثة محلولة/)).toBeVisible();
  await sp.goto("/portal/support");
  await expect(sp.getByText("أهلًا سارة، الخدمة متاحة وسنرسل لك التفاصيل.")).toBeVisible();
});

test("a customer message pops up for staff anywhere in the dashboard, appears in notifications, and can be answered from the popup", async ({
  browser,
}) => {
  const student = await createAccount("support-popup", `ليث المستفسر ${RUN}`);
  const sp = await pageAs(browser, student.email);
  const agent = await createStaff("employee", "موظفة الاستقبال");
  const ap = await (await browser.newContext()).newPage();
  await staffLogin(ap, agent.email);
  await ap.goto("/admin");
  await ap.waitForLoadState("networkidle");

  await sp.goto("/portal/services");
  await sp.getByRole("button", { name: "تواصل مع فريق بحث" }).click();
  const panel = sp.getByRole("dialog", { name: "تحدث مع فريق بحث" });
  await panel.getByPlaceholder("اكتب رسالتك…").fill(`هل تقدمون خدمة الترجمة؟ ${RUN}`);
  await panel.getByRole("button", { name: "إرسال" }).click();

  // the conversation pops up on the dashboard page the agent is on
  const dock = ap.getByRole("dialog", { name: new RegExp(`ليث المستفسر ${RUN}`) });
  await expect(dock.getByText(`هل تقدمون خدمة الترجمة؟ ${RUN}`)).toBeVisible({ timeout: 20_000 });
  // and in the notifications, with the message preview
  await ap.getByRole("button", { name: /الإشعارات/ }).click();
  await expect(ap.getByText(`رسالة دعم جديدة من ليث المستفسر ${RUN}: هل تقدمون خدمة الترجمة؟ ${RUN}`)).toBeVisible();
  await ap.keyboard.press("Escape");

  // reply from the popup; the customer receives it live
  await dock.getByPlaceholder("اكتب رسالتك…").fill("نعم، نقدم الترجمة الأكاديمية.");
  await dock.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(panel.getByText("نعم، نقدم الترجمة الأكاديمية.")).toBeVisible({ timeout: 20_000 });

  // the popup can be turned off for this browser from the inbox page
  await dock.getByRole("button", { name: "إيقاف النوافذ المنبثقة لرسائل الدعم" }).click();
  await ap.goto("/admin/support");
  await expect(ap.getByRole("switch", { name: "إظهار رسائل الدعم الجديدة كنافذة منبثقة" })).not.toBeChecked();
});
