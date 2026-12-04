import { expect, test } from "@playwright/test";
import { minimalDocx } from "../fixtures/docx";
import { admin, createStaff, staffLogin } from "./helpers";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const RUN = Date.now().toString(36);
const BODY = "يتناول هذا الفصل الإطار النظري للدراسة ومفاهيمها الأساسية بشكل مفصل وواضح.";

test("catalogue staff import several Word files as reviewed drafts (details read from each file)", async ({ page }) => {
  const withAbstract = await minimalDocx(
    [
      { style: "Title", text: `أثر الألعاب التعليمية في تعلم الرياضيات ${RUN}` },
      { style: "heading 1", text: "الملخص" },
      { text: "تهدف الدراسة إلى قياس أثر الألعاب التعليمية في تحصيل تلامذة المرحلة الابتدائية." },
      { style: "heading 1", text: "المقدمة" },
      { text: BODY },
      { style: "heading 1", text: "الفصل الثاني: الإطار النظري" },
      { text: BODY },
    ],
    { pages: 37 },
  );
  const noAbstract = await minimalDocx([{ text: BODY }, { text: BODY }]);

  const sa = await createStaff("super_admin", "مستورد البحوث");
  await staffLogin(page, sa.email);
  await page.goto("/admin/ready-research");
  await page.getByRole("link", { name: "استيراد من ملفات Word" }).click();
  await expect(page).toHaveURL(/\/admin\/ready-research\/import$/);
  // The stack runs the declared AI test adapter: it is labelled, never presented as a real model.
  await expect(page.getByText(/وضع اختبار معلن/)).toBeVisible();

  await page.getByLabel("ملفات Word (.docx)").setInputFiles([
    { name: `games-${RUN}.docx`, mimeType: DOCX_MIME, buffer: Buffer.from(withAbstract) },
    { name: `بحث_بدون_ملخص_${RUN}.docx`, mimeType: DOCX_MIME, buffer: Buffer.from(noAbstract) },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not word") },
  ]);
  await expect(page.getByText("ليس ملف Word (.docx)")).toBeVisible();
  await page.getByLabel("السعر الافتراضي (د.ع) — اختياري").fill("20000");
  await page.getByRole("button", { name: "بدء الاستيراد" }).click();
  await expect(page.getByText("تم إنشاء المسودة")).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByText("وضع الاختبار: لم يُستدعَ نموذج").first()).toBeVisible();
  await expect(page.getByText("ينقصه: الملخص")).toBeVisible();

  const { data: rows } = await admin()
    .from("ready_research")
    .select("id, title, summary, table_of_contents, pages, price, is_published, document_id, autofill")
    .eq("created_by", sa.id)
    .order("created_at");
  expect(rows).toHaveLength(2);
  const [a, b] = rows!;
  expect(a).toMatchObject({
    title: `أثر الألعاب التعليمية في تعلم الرياضيات ${RUN}`,
    summary: "تهدف الدراسة إلى قياس أثر الألعاب التعليمية في تحصيل تلامذة المرحلة الابتدائية.",
    table_of_contents: "الملخص\nالمقدمة\nالفصل الثاني: الإطار النظري",
    pages: 37,
    price: 20000,
    is_published: false,
  });
  expect(a!.document_id).not.toBeNull();
  // no abstract in the file → summary stays empty (never invented); title from the file name
  expect(b).toMatchObject({ title: `بحث بدون ملخص ${RUN}`, summary: null, is_published: false });

  // review screen: sources are shown; publishing the incomplete draft is refused
  await page.goto(`/admin/ready-research/${b!.id}`);
  await expect(page.getByText("العنوان مأخوذ من اسم الملف، عدّله إن لزم.")).toBeVisible();
  await page.getByRole("button", { name: "نشر" }).click();
  await expect(page.getByText("أكمل الملخص والسعر وارفع ملف Word قبل النشر.")).toBeVisible();

  await page.goto(`/admin/ready-research/${a!.id}`);
  await expect(page.getByText(/قُرئت من ملف Word: .*الملخص/)).toBeVisible();
  await page.getByRole("button", { name: "نشر" }).click();
  await expect(page.getByText("تم نشر البحث")).toBeVisible();
});
