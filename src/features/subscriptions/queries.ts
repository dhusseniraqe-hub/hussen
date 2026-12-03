import "server-only";
import { createClient } from "@/lib/supabase/server";

const PLAN_COLS =
  "id, code, name_ar, name_en, description_ar, description_en, price_monthly, price_yearly, currency, ai_requests_monthly, search_requests_daily, storage_mb, max_projects, is_active, sort_order";

export async function activePlans() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("subscription_plans")
    .select(PLAN_COLS)
    .eq("is_active", true)
    .order("sort_order");
  return data ?? [];
}

export async function allPlans() {
  const supabase = await createClient();
  const { data } = await supabase.from("subscription_plans").select(PLAN_COLS).order("sort_order");
  return data ?? [];
}

export type PlanRow = Awaited<ReturnType<typeof allPlans>>[number];

/** The caller's live subscription (if any) and open subscription invoice with pending payments. */
export async function mySubscriptionState(userId: string) {
  const supabase = await createClient();
  const [{ data: sub }, { data: inv }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("id, plan_id, status, billing_period, current_period_end, cancel_at_period_end")
      .eq("profile_id", userId)
      .in("status", ["trialing", "active", "past_due"])
      .gt("current_period_end", new Date().toISOString())
      .maybeSingle(),
    supabase
      .from("invoices")
      .select("id, invoice_number, total, balance, status, subscription_plan_id, billing_period")
      .eq("profile_id", userId)
      .not("subscription_plan_id", "is", null)
      .in("status", ["issued", "partially_paid"])
      .maybeSingle(),
  ]);
  let pending = 0;
  if (inv) {
    const { data } = await supabase.from("payments").select("amount").eq("invoice_id", inv.id).eq("status", "pending");
    pending = (data ?? []).reduce((s, p) => s + Number(p.amount), 0);
  }
  return { subscription: sub ?? null, openInvoice: inv ? { ...inv, pending } : null };
}

export async function adminSubscriptions() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("id, profile_id, plan_id, status, billing_period, current_period_end, cancel_at_period_end, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  const profileIds = [...new Set(rows.map((r) => r.profile_id))];
  const planIds = [...new Set(rows.map((r) => r.plan_id))];
  const [{ data: profiles }, { data: plans }] = await Promise.all([
    profileIds.length
      ? supabase.from("profiles").select("id, full_name, email").in("id", profileIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
    planIds.length
      ? supabase.from("subscription_plans").select("id, code, name_ar, name_en").in("id", planIds)
      : Promise.resolve({ data: [] as { id: string; code: string; name_ar: string; name_en: string }[] }),
  ]);
  const pById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const plById = new Map((plans ?? []).map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, profile: pById.get(r.profile_id) ?? null, plan: plById.get(r.plan_id) ?? null }));
}

export async function aiUsageReport(days = 30) {
  const supabase = await createClient();
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  const { data } = await supabase.rpc("ai_usage_report", { p_from: d(from), p_to: d(to) });
  return data ?? [];
}
