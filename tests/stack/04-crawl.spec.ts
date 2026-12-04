import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { AI_TOOL_IDS } from "@/lib/ai/tool-defs";
import { admin, asUser, createAccount, createStaff, pageAs, staffLogin } from "./helpers";

/** Every page.tsx under a route group, as URL patterns ("/admin/orders/[id]"). */
function routes(base: string): string[] {
  const root = join(process.cwd(), "src/app");
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name === "page.tsx") out.push("/" + relative(root, dir).split("\\").join("/"));
    }
  };
  walk(join(root, base));
  return out.sort();
}

type Problem = { url: string; issue: string };

/** Opens a page and reports server errors, error boundaries, 404s and browser errors. */
async function check(page: Page, url: string, problems: Problem[]) {
  const errors: string[] = [];
  const onConsole = (m: { type(): string; text(): string }) => {
    // resource failures are reported with their URL by onResponse
    if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text());
  };
  const onPageError = (e: Error) => errors.push(e.message);
  const onResponse = (r: { status(): number; url(): string }) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
  };
  page.on("response", onResponse);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  try {
    const res = await page.goto(url);
    await page.waitForLoadState("networkidle");
    const status = res?.status() ?? 0;
    if (status >= 400) problems.push({ url, issue: `HTTP ${status}` });
    const body = await page.locator("body").innerText();
    if (body.includes("حدث خطأ")) problems.push({ url, issue: "error boundary" });
    if (/\b404\b/.test(body) && body.includes("الصفحة غير موجودة")) problems.push({ url, issue: "not found" });
    if (body.includes("لا تملك صلاحية الوصول")) problems.push({ url, issue: "forbidden" });
    if ((await page.locator("h1").count()) === 0) problems.push({ url, issue: "no <h1>" });
    for (const e of errors) problems.push({ url, issue: `browser: ${e.slice(0, 200)}` });
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
}

test.describe("every screen renders against the real stack", () => {
  test("admin: all pages as Super Admin (with MFA), including detail pages", async ({ page }) => {
    test.setTimeout(300_000);
    const db = admin();
    // make sure every detail page has a real row to show
    const student = await createAccount("crawl", "طالب الزحف");
    const api = await asUser(student.email);
    const { data: services } = await db.from("services").select("id, slug").eq("is_active", true).limit(1);
    const { data: orderId, error } = await api.rpc("portal_submit_request", {
      p_service_id: services![0]!.id,
      p_title: "طلب لاختبار الواجهات",
      p_details: "تفاصيل كافية لاختبار جميع صفحات التفاصيل في لوحة الإدارة.",
    });
    if (error) throw error;

    await db.from("employees").insert({ full_name: "موظف للاختبار" });
    await db.from("research_sources").insert({ title: "Source for UI crawl (test data)" });
    await db
      .from("ready_research")
      .insert({ title: "بحث جاهز لاختبار الواجهات", summary: "ملخص بحث جاهز لاختبار صفحات الإدارة.", price: 10000 });
    const first = async (table: string) => {
      const { data } = await db
        .from(table as "orders")
        .select("id")
        .order("created_at", { ascending: false })
        .limit(1);
      return data?.[0]?.id as string | undefined;
    };
    const params: Record<string, string | undefined> = {
      "/admin/orders/[id]": orderId as unknown as string,
      "/admin/orders/[id]/edit": orderId as unknown as string,
      "/admin/customers/[id]": await first("customers"),
      "/admin/customers/[id]/edit": await first("customers"),
      "/admin/services/[id]": services![0]!.id,
      "/admin/invoices/[id]": await first("invoices"),
      "/admin/documents/[id]": await first("documents"),
      "/admin/employees/[id]": await first("employees"),
      "/admin/library/[id]": await first("research_sources"),
      "/admin/ready-research/[id]": await first("ready_research"),
    };

    const sa = await createStaff("super_admin", "المدير العام");
    await staffLogin(page, sa.email);
    const problems: Problem[] = [];
    const skipped: string[] = [];
    for (const route of routes("admin")) {
      let url = route;
      if (route.includes("[")) {
        const id = params[route];
        if (!id) {
          skipped.push(route);
          continue;
        }
        url = route.replace(/\[[^\]]+\]/, id);
      }
      await check(page, url, problems);
    }
    console.log(
      `admin crawl: ${routes("admin").length - skipped.length} pages, skipped (no data): ${skipped.join(", ") || "none"}`,
    );
    expect(problems).toEqual([]);
  });

  test("portal: all pages as a student, including every AI tool", async ({ browser }) => {
    test.setTimeout(300_000);
    const db = admin();
    const student = await createAccount("crawl-portal", "طالبة الزحف");
    const api = await asUser(student.email);
    const { data: services } = await db.from("services").select("id, slug").eq("is_active", true).limit(1);
    const { data: orderId } = await api.rpc("portal_submit_request", {
      p_service_id: services![0]!.id,
      p_title: "طلب البوابة",
      p_details: "تفاصيل كافية لاختبار صفحة الطلب في البوابة.",
    });
    const page = await pageAs(browser, student.email);
    const problems: Problem[] = [];
    for (const route of routes("portal")) {
      if (route === "/portal/payments/sandbox") continue; // 404 by design in production builds
      if (route === "/portal/ai/documents/[id]") continue; // covered by 03-documents-ai-plans
      if (route === "/portal/ai/tools/[tool]") {
        for (const tool of AI_TOOL_IDS) await check(page, `/portal/ai/tools/${tool}`, problems);
        continue;
      }
      const url = route
        .replace("/portal/orders/[id]", `/portal/orders/${orderId}`)
        .replace("/portal/services/[slug]", `/portal/services/${services![0]!.slug}`);
      await check(page, url, problems);
    }
    expect(problems).toEqual([]);
  });

  test("RBAC in the UI: an employee sees only what their role allows", async ({ page }) => {
    const emp = await createStaff("employee", "موظف");
    await staffLogin(page, emp.email);
    for (const url of ["/admin/users", "/admin/settings", "/admin/audit", "/admin/payments", "/admin/subscriptions"]) {
      await page.goto(url);
      await expect(page.getByText("لا تملك صلاحية الوصول"), url).toBeVisible();
    }
    const nav = page.getByRole("navigation", { name: "لوحة الإدارة" });
    await expect(nav.getByRole("link", { name: "المستخدمون والأدوار" })).toHaveCount(0);
  });
});
