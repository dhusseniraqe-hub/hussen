import { expect, test } from "@playwright/test";
import { minimalPdf } from "../fixtures/pdf";
import { admin, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const studentPage = pageAs;

test.describe.configure({ mode: "serial" });

test.describe("documents, chat with PDF (RAG) and AI tools — declared test adapter", () => {
  let student: { id: string; email: string };
  let documentId = "";
  let versionId = "";

  test("student uploads a PDF to private Storage", async ({ browser }) => {
    student = await createAccount("rag", "سارة جواد");
    const page = await studentPage(browser, student.email);
    await page.goto("/portal/ai/documents");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "رفع ملف" }).first().click();
    const pdf = minimalPdf([
      ["Chapter 1: Introduction to water scarcity in the Tigris basin"],
      ["Chapter 3 Methods: a survey of 240 farmers in Basra province"],
    ]);
    await page
      .getByRole("dialog")
      .getByLabel("الملف", { exact: true })
      .setInputFiles({ name: "thesis.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) });
    await page.getByRole("dialog").getByRole("button", { name: "رفع ملف" }).click();
    await expect(page.getByText("thesis", { exact: false }).first()).toBeVisible();

    const db = admin();
    const { data: doc } = await db
      .from("documents")
      .select("id, ai_status, ai_processing_consent")
      .eq("owner_profile_id", student.id)
      .single();
    expect(doc).toMatchObject({ ai_status: "none", ai_processing_consent: false });
    documentId = doc!.id;
    const { data: v } = await db
      .from("document_versions")
      .select("id, storage_path")
      .eq("document_id", documentId)
      .single();
    versionId = v!.id;
    expect(v!.storage_path).toContain(`/portal/${student.id}/`);
  });

  test("the owner downloads through a signed URL; another student cannot", async ({ browser }) => {
    const page = await studentPage(browser, student.email);
    const res = await page.request.get(`/portal/files/${versionId}`);
    expect(res.ok()).toBe(true);
    expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const other = await createAccount("peek", "طالب فضولي");
    const op = await studentPage(browser, other.email);
    const denied = await op.request.get(`/portal/files/${versionId}`, { maxRedirects: 0 });
    expect(denied.status()).not.toBe(200);
    await op.goto(`/portal/ai/documents/${documentId}`);
    await expect(op.getByText("thesis")).toHaveCount(0);
  });

  test("nothing is processed without consent; with consent the file is chunked per page", async ({ browser }) => {
    const page = await studentPage(browser, student.email);
    await page.goto("/portal/ai/documents");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "تفعيل المعالجة" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "تفعيل المعالجة" })).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "تفعيل المعالجة" }).click();
    await expect(page.getByText(/تمت معالجة الملف/)).toBeVisible();

    const db = admin();
    const { data: chunks } = await db
      .from("document_chunks")
      .select("page_number")
      .eq("document_version_id", versionId)
      .order("page_number");
    expect(chunks?.map((c) => c.page_number)).toEqual([1, 2]);
  });

  test("chat with the PDF cites the page; usage is metered", async ({ browser }) => {
    const page = await studentPage(browser, student.email);
    await page.goto(`/portal/ai/documents/${documentId}`);
    await page.waitForLoadState("networkidle");
    await page.getByLabel("سؤالك عن الملف").fill("How many farmers were surveyed in Basra?");
    await page.getByRole("button", { name: "اسأل" }).click();
    await expect(page.getByText("[TEST MODE — no AI model was called]")).toBeVisible();
    await expect(page.getByText("وضع الاختبار").first()).toBeVisible();
    // the test adapter quotes the first retrieved source: the page that matches the question
    await expect(page.getByText("240 farmers").first()).toBeVisible();
    await expect(page.getByText("ص 2").first()).toBeVisible();

    const { data: usage } = await admin()
      .from("ai_usage")
      .select("tool, status, provider")
      .eq("profile_id", student.id);
    expect(usage).toEqual([{ tool: "chat_document", status: "ok", provider: "test" }]);
  });

  test("a writing tool runs in declared test mode and counts against the quota", async ({ browser }) => {
    const page = await studentPage(browser, student.email);
    await page.goto("/portal/ai/tools/summarize");
    await page.waitForLoadState("networkidle");
    await page
      .getByLabel("النص")
      .fill("هذه فقرة تجريبية عن شح المياه في حوض دجلة وتأثيره على الزراعة في البصرة. ".repeat(3));
    await page.getByRole("button", { name: "تشغيل" }).click();
    await expect(page.getByText("[TEST MODE — no AI model was called]")).toBeVisible();
    await page.goto("/portal/ai");
    await expect(page.getByText(/2 من 20/)).toBeVisible();
  });

  test("withdrawing consent deletes the derived chunks", async ({ browser }) => {
    const page = await studentPage(browser, student.email);
    await page.goto(`/portal/ai/documents/${documentId}`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "سحب الموافقة" }).click();
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm.count())
      await confirm
        .getByRole("button", { name: /سحب الموافقة|تأكيد/ })
        .last()
        .click();
    await expect(page.getByText("تم سحب الموافقة وحذف البيانات المشتقة")).toBeVisible();
    const { count } = await admin()
      .from("document_chunks")
      .select("id", { count: "exact", head: true })
      .eq("document_version_id", versionId);
    expect(count).toBe(0);
  });
});

test.describe("subscriptions: paid plan activates only after the accountant confirms", () => {
  test("student subscribes to the researcher plan and pays by transfer receipt", async ({ browser }) => {
    const student = await createAccount("sub", "علي كريم");
    const page = await studentPage(browser, student.email);
    await page.goto("/portal/plans");
    await page.waitForLoadState("networkidle");
    const card = page.locator('[data-slot="card"]').filter({
      has: page.locator('[data-slot="card-title"]', { hasText: /^باحث/ }),
    });
    await card.getByRole("button", { name: /اختيار · شهري/ }).click();
    await expect(page.getByText("فاتورة اشتراك مفتوحة")).toBeVisible();

    await page.getByRole("button", { name: "ادفع بوصل تحويل" }).click();
    await page.getByRole("dialog").getByLabel("رقم العملية", { exact: true }).fill(`SUB-${Date.now()}`);
    await page
      .getByRole("dialog")
      .getByLabel(/صورة الوصل/)
      .setInputFiles({ name: "r.png", mimeType: "image/png", buffer: PNG });
    await page
      .getByRole("dialog")
      .getByRole("button")
      .filter({ hasText: /إرسال|ادفع/ })
      .last()
      .click();
    await expect(page.getByText("دفعتك بانتظار تأكيد المحاسب.")).toBeVisible();
    // still on the free plan until confirmation
    await expect(page.locator('[data-slot="card-title"]').first()).toContainText("مجاني");

    const db = admin();
    const { data: pay } = await db
      .from("payments")
      .select("payment_number, purpose, status")
      .eq("payer_profile_id", student.id)
      .single();
    expect(pay).toMatchObject({ purpose: "subscription", status: "pending" });

    const acc = await createStaff("accountant", "محاسب الاشتراكات");
    const ap = await (await browser.newContext()).newPage();
    await staffLogin(ap, acc.email);
    await ap.goto("/admin/payments");
    const row = ap
      .getByRole("row")
      .filter({ hasText: pay!.payment_number ?? "" })
      .first();
    await row.getByRole("button", { name: "تأكيد" }).click();
    await expect(row.getByText("مؤكدة")).toBeVisible();

    await page.reload();
    await expect(page.locator('[data-slot="card-title"]').first()).toContainText("باحث");
    await page.goto("/portal/ai");
    await expect(page.getByText(/من 300/)).toBeVisible();
  });
});
