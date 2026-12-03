import { expect, test, type Browser, type Page } from "@playwright/test";
import { admin, asUser, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

// 1×1 PNG (valid magic bytes; the server re-checks them after upload)
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

test.describe.configure({ mode: "serial" });

test.describe("order journey: request → quotation → acceptance → receipt → confirmation", () => {
  const title = `تحليل إحصائي ${Date.now()}`;
  let student: { id: string; email: string };
  let orderId = "";

  test("student submits a service request from the portal", async ({ browser }) => {
    student = await createAccount("journey", "مريم حسن");
    const page = await pageAs(browser, student.email);
    await expect(page).toHaveURL(/\/portal/);
    await page.goto("/portal/request");
    const service = page.getByLabel("الخدمة");
    await service.selectOption({ label: "التحليل الإحصائي" });
    await page.getByLabel("عنوان العمل").fill(title);
    await page.getByLabel("التفاصيل والمتطلبات").fill("تحليل SPSS لاستبيان من 240 مزارعًا في البصرة، مع تفسير النتائج.");
    const units = page.getByLabel("عدد الصفحات / الوحدات");
    if (await units.isEnabled()) await units.fill("10");
    await page.getByRole("button", { name: "إرسال الطلب" }).click();
    await expect(page).toHaveURL(/\/portal\/orders\/[0-9a-f-]{36}/);
    orderId = /orders\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    await expect(page.getByText(title).first()).toBeVisible();
    await expect(page.getByText("بانتظار عرض السعر من الفريق.")).toBeVisible();
  });

  test("another student can neither see the order nor read it through the API", async ({ browser }) => {
    const other = await createAccount("intruder", "طالب آخر");
    const api = await asUser(other.email);
    const { data } = await api.from("orders").select("id").eq("id", orderId);
    expect(data).toEqual([]);
    const page = await pageAs(browser, other.email);
    await page.goto(`/portal/orders/${orderId}`);
    await expect(page.getByText(title)).toHaveCount(0);
  });

  test("office manager sends a quotation (with MFA)", async ({ browser }) => {
    const mgr = await createStaff("office_manager", "مدير المكتب");
    const page = await newPage(browser);
    await staffLogin(page, mgr.email);
    await page.goto(`/admin/orders/${orderId}`);
    await page.waitForLoadState("networkidle"); // hydrated
    await expect(page.getByText(title).first()).toBeVisible();
    await page.getByLabel("المبلغ (IQD)").fill("100000");
    await page.getByLabel("العربون").fill("40000");
    await page.getByRole("button", { name: "عرض سعر جديد" }).click();
    await expect(page.getByText("تم حفظ المسودة")).toBeVisible();
    await page.getByRole("button", { name: "إرسال للطالب" }).click();
    const quote = () =>
      admin().from("quotations").select("status, amount, deposit_amount").eq("order_id", orderId).single();
    await expect.poll(async () => (await quote()).data?.status).toBe("sent");
    expect((await quote()).data).toMatchObject({ amount: 100000, deposit_amount: 40000 });
  });

  test("student accepts the quotation and submits the deposit with a receipt upload (Storage)", async ({ browser }) => {
    const page = await pageAs(browser, student.email);
    await page.goto(`/portal/orders/${orderId}`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "قبول العرض" }).click();
    await expect(page.getByText("تم قبول العرض")).toBeVisible();
    await expect(page.getByText("مقبول").first()).toBeVisible();
    const { data: accepted } = await admin().from("orders").select("status, total").eq("id", orderId).single();
    expect(accepted).toMatchObject({ status: "awaiting_payment", total: 100000 });

    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "دفع العربون" }).click();
    await page.getByLabel("المبلغ المحوّل").fill("40000");
    await page.getByLabel("رقم الحوالة / العملية").fill(`TRX-${Date.now()}`);
    await page.getByLabel("صورة الوصل").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "إرسال الدفعة للمراجعة" }).click();
    await expect(page.getByText("تم إرسال الدفعة وهي بانتظار التأكيد")).toBeVisible();

    const db = admin();
    const { data: pay } = await db.from("payments").select("status, amount").eq("order_id", orderId);
    expect(pay).toEqual([{ status: "pending", amount: 40000 }]);
    const { data: files } = await db.from("documents").select("id, category").eq("order_id", orderId);
    expect(files?.some((f) => f.category === "receipt")).toBe(true);
  });

  test("accountant confirms the payment; the student sees it as paid", async ({ browser }) => {
    const acc = await createStaff("accountant", "المحاسب");
    const page = await newPage(browser);
    await staffLogin(page, acc.email);
    const { data: p } = await admin().from("payments").select("payment_number").eq("order_id", orderId).single();
    await page.goto("/admin/payments");
    const row = page
      .getByRole("row")
      .filter({ hasText: p!.payment_number ?? "" })
      .first();
    await row.getByRole("button", { name: "تأكيد" }).click();
    await expect(row.getByText("مؤكدة")).toBeVisible();

    const { data: order } = await admin().from("orders").select("amount_paid").eq("id", orderId).single();
    expect(Number(order!.amount_paid)).toBe(40000);

    const sp = await pageAs(browser, student.email);
    await sp.goto("/portal/notifications");
    await expect(sp.getByText(/تم تأكيد دفعتك/)).toBeVisible();
  });
});
