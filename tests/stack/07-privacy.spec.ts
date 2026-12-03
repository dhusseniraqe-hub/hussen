import { expect, test } from "@playwright/test";
import { admin, asUser, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

test("a student downloads only their own data and can request (and withdraw) account deletion", async ({ browser }) => {
  const db = admin();
  const { data: services } = await db.from("services").select("id").eq("is_active", true).limit(1);
  const submit = async (email: string, title: string) => {
    const { data, error } = await (
      await asUser(email)
    ).rpc("portal_submit_request", {
      p_service_id: services![0]!.id,
      p_title: title,
      p_details: "تفاصيل كافية لاختبار تصدير البيانات الشخصية.",
    });
    if (error) throw error;
    return data as unknown as string;
  };
  const me = await createAccount("privacy", "طالبة الخصوصية");
  const other = await createAccount("privacy-other", "طالب آخر");
  const myOrder = await submit(me.email, "طلبي الخاص للتصدير");
  await submit(other.email, "طلب طالب آخر لا يجب أن يظهر");
  const { data: order } = await db.from("orders").select("office_id").eq("id", myOrder).single();
  const { data: staff } = await db.from("profiles").select("id").eq("account_type", "staff").limit(1);
  await db.from("messages").insert([
    {
      order_id: myOrder,
      office_id: order!.office_id,
      sender_id: staff![0]!.id,
      body: "رد عام للطالبة",
      is_internal: false,
    },
    {
      order_id: myOrder,
      office_id: order!.office_id,
      sender_id: staff![0]!.id,
      body: "ملاحظة داخلية سرية",
      is_internal: true,
    },
  ]);

  const page = await pageAs(browser, me.email);
  await page.goto("/portal/profile");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "تنزيل نسخة من بياناتي (JSON)" }).click();
  const file = await (await download).path();
  const data = JSON.parse(await (await import("node:fs/promises")).readFile(file, "utf8"));
  expect(data.format).toBe("bahith-personal-data/1");
  expect(data.profile.email).toBe(me.email);
  expect(data.orders.map((o: { title: string }) => o.title)).toEqual(["طلبي الخاص للتصدير"]);
  expect(data.messages.map((m: { body: string }) => m.body)).toEqual(["رد عام للطالبة"]);
  expect(JSON.stringify(data)).not.toContain("طلب طالب آخر");
  expect(JSON.stringify(data)).not.toContain("ملاحظة داخلية سرية");
  expect(JSON.stringify(data)).not.toContain("internal_notes");

  // anonymous: no export
  const anon = await (await browser.newContext()).request.get("/api/me/export");
  expect(anon.status()).toBe(401);

  // request deletion → visible to the administrators → withdraw
  await page.getByRole("button", { name: "طلب حذف الحساب" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "طلب حذف الحساب" }).click();
  await expect(page.getByRole("status").filter({ hasText: "قيد المراجعة" })).toBeVisible();

  const sa = await createStaff("super_admin", "مدير الخصوصية");
  const ap = await (await browser.newContext()).newPage();
  await staffLogin(ap, sa.email);
  await ap.goto(`/admin/users?filter=deletion&q=${encodeURIComponent(me.email)}`);
  await expect(ap.getByRole("row").filter({ hasText: me.email }).getByText("طلب حذف")).toBeVisible();

  await page.getByRole("button", { name: "سحب طلب الحذف" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "سحب طلب الحذف" }).click();
  await expect(page.getByRole("button", { name: "طلب حذف الحساب" })).toBeVisible();
  const { data: prof } = await db.from("profiles").select("deletion_requested_at").eq("email", me.email).single();
  expect(prof!.deletion_requested_at).toBeNull();
});
