import { expect, test } from "@playwright/test";
import { admin, asUser, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

test("order chat is live both ways (Supabase Realtime) and internal notes never reach the student", async ({
  browser,
}) => {
  const student = await createAccount("chat", "نور الهدى");
  const api = await asUser(student.email);
  const { data: services } = await admin().from("services").select("id").eq("is_active", true).limit(1);
  const { data: orderId, error } = await api.rpc("portal_submit_request", {
    p_service_id: services![0]!.id,
    p_title: "طلب لاختبار المحادثة",
    p_details: "تفاصيل كافية لاختبار المحادثة المباشرة بين الطالب والمكتب.",
  });
  if (error) throw error;

  const sp = await pageAs(browser, student.email);
  await sp.goto(`/portal/orders/${orderId}`);
  await expect(sp.getByText("مباشر").first()).toBeVisible();

  const mgr = await createStaff("office_manager", "منسق الطلبات");
  const ap = await (await browser.newContext()).newPage();
  await staffLogin(ap, mgr.email);
  await ap.goto(`/admin/orders/${orderId}`);
  await ap.waitForLoadState("networkidle");
  await sp.waitForLoadState("networkidle");

  // student → staff, no reload
  await sp.getByPlaceholder("اكتب رسالتك…").fill("مرحبًا، متى يمكن البدء؟");
  await sp.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(ap.getByText("مرحبًا، متى يمكن البدء؟")).toBeVisible({ timeout: 20_000 });

  // staff internal note: visible to staff only
  await ap.getByLabel("ملاحظة داخلية (لا يراها الطالب)").check();
  await ap.getByPlaceholder("اكتب رسالتك…").fill("ملاحظة داخلية: تحقق من دليل الجامعة");
  await ap.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(ap.getByText("ملاحظة داخلية: تحقق من دليل الجامعة")).toBeVisible();

  // staff → student, no reload
  await ap.getByLabel("ملاحظة داخلية (لا يراها الطالب)").uncheck();
  await ap.getByPlaceholder("اكتب رسالتك…").fill("أهلًا بك، سنبدأ غدًا.");
  await ap.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(sp.getByText("أهلًا بك، سنبدأ غدًا.")).toBeVisible({ timeout: 20_000 });

  await expect(sp.getByText("ملاحظة داخلية: تحقق من دليل الجامعة")).toHaveCount(0);
  await sp.reload();
  await expect(sp.getByText("أهلًا بك، سنبدأ غدًا.")).toBeVisible();
  await expect(sp.getByText("ملاحظة داخلية: تحقق من دليل الجامعة")).toHaveCount(0);
  // nor through the API
  const { data: msgs } = await api
    .from("messages")
    .select("body")
    .eq("order_id", orderId as unknown as string);
  expect(msgs?.map((m) => m.body).sort()).toEqual(["أهلًا بك، سنبدأ غدًا.", "مرحبًا، متى يمكن البدء؟"].sort());
});
