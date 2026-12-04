import { expect, test } from "@playwright/test";
import { admin, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

test.describe.configure({ mode: "serial" });

/** Smallest bytes the upload pipeline accepts as a Word document (OOXML zip with word/document.xml). */
const DOCX = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from("[Content_Types].xml word/document.xml ready research test file"),
]);
// Unique per run: the local stack keeps data between runs.
const TITLE = `أثر التعليم الإلكتروني على تحصيل طلبة الجامعات العراقية ${Date.now().toString(36)}`;

test.describe("ready-made research: publish → buy → pay → confirm → download", () => {
  let itemId = "";
  let student: { id: string; email: string };

  test("catalogue staff create an item, upload the Word file and publish it", async ({ page }) => {
    const sa = await createStaff("super_admin", "مدير البحوث الجاهزة");
    await staffLogin(page, sa.email);
    await page.goto("/admin/ready-research/new");
    await page.getByLabel("عنوان البحث").fill(TITLE);
    await page.getByLabel("التخصص").fill("التربية");
    await page.getByLabel("عدد الصفحات").fill("42");
    await page.getByLabel("السعر (د.ع)").fill("25000");
    await page.getByLabel("الملخص").fill("دراسة ميدانية عن أثر التعليم الإلكتروني على التحصيل الدراسي.");
    await page.getByLabel("فهرس المحتويات").fill("المقدمة\nالإطار النظري\nالنتائج");
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page).toHaveURL(/\/admin\/ready-research\/[0-9a-f-]{36}$/);
    itemId = page.url().split("/").pop()!;

    // publishing without a file is refused
    await page.getByRole("button", { name: "نشر" }).click();
    await expect(page.getByText("ارفع ملف Word قبل نشر البحث.")).toBeVisible();

    await page.getByRole("button", { name: "رفع ملف Word" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("الملف", { exact: true }).setInputFiles({
      name: "research.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: DOCX,
    });
    await dialog.getByRole("button", { name: "رفع ملف" }).click();
    await expect(page.getByText("تم ربط الملف بالبحث")).toBeVisible();
    await expect(page.getByText("research.docx")).toBeVisible();

    await page.getByRole("button", { name: "نشر" }).click();
    await expect(page.getByText("تم نشر البحث")).toBeVisible();
    const { data } = await admin().from("ready_research").select("is_published, document_id").eq("id", itemId).single();
    expect(data!.is_published).toBe(true);
    expect(data!.document_id).not.toBeNull();
  });

  test("visitors see the catalogue and details but not the file", async ({ page, request }) => {
    await page.goto("/ready-research");
    await page.getByRole("link", { name: TITLE }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    await expect(page.getByText("الإطار النظري")).toBeVisible();
    await expect(page.getByRole("link", { name: "سجّل الدخول للشراء" })).toBeVisible();
    const res = await request.get(`/portal/ready-research/${itemId}/download`, { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");
  });

  test("a student buys, pays by transfer reference and waits for confirmation", async ({ browser }) => {
    student = await createAccount("rr-buyer", "زينب كاظم");
    const page = await pageAs(browser, student.email);
    await page.goto(`/ready-research/${itemId}`);
    await page.getByRole("button", { name: "شراء البحث" }).click();
    await expect(page.getByText(/فاتورة شراء مفتوحة/)).toBeVisible();
    // no download before payment is confirmed
    expect((await page.request.get(`/portal/ready-research/${itemId}/download`, { maxRedirects: 0 })).status()).toBe(
      404,
    );

    await page.getByRole("button", { name: "ادفع وارفع الإيصال" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("رقم العملية", { exact: true }).fill(`ZC-${Date.now().toString(36)}`);
    await dialog.getByRole("button", { name: "إرسال الدفعة للمراجعة" }).click();
    await expect(page.getByText("دفعتك قيد التأكيد من المحاسب")).toBeVisible();

    const { data: inv } = await admin()
      .from("invoices")
      .select("id, total, status")
      .eq("profile_id", student.id)
      .eq("ready_research_id", itemId)
      .single();
    expect(inv).toMatchObject({ total: 25000, status: "issued" });
  });

  test("the accountant confirms; the student downloads the Word file, another student cannot", async ({ browser }) => {
    const acc = await createStaff("accountant", "محاسب البحوث");
    const ap = await (await browser.newContext()).newPage();
    await staffLogin(ap, acc.email);
    const { data: inv } = await admin()
      .from("invoices")
      .select("id")
      .eq("profile_id", student.id)
      .eq("ready_research_id", itemId)
      .single();
    const { data: p } = await admin().from("payments").select("payment_number").eq("invoice_id", inv!.id).single();
    await ap.goto("/admin/payments");
    const row = ap
      .getByRole("row")
      .filter({ hasText: p!.payment_number ?? "" })
      .first();
    await row.getByRole("button", { name: "تأكيد" }).click();
    await expect(row.getByText("مؤكدة")).toBeVisible();

    const page = await pageAs(browser, student.email);
    await page.goto("/portal/ready-research");
    await expect(page.getByRole("link", { name: TITLE }).first()).toBeVisible();
    const res = await page.request.get(`/portal/ready-research/${itemId}/download`);
    expect(res.ok()).toBe(true);
    expect((await res.body()).subarray(0, 2).toString()).toBe("PK");

    await page.goto("/portal/notifications");
    await expect(page.getByText(/تم تأكيد شراء البحث/)).toBeVisible();

    const other = await createAccount("rr-peek", "طالب آخر");
    const op = await pageAs(browser, other.email);
    expect((await op.request.get(`/portal/ready-research/${itemId}/download`, { maxRedirects: 0 })).status()).toBe(404);
  });
});
