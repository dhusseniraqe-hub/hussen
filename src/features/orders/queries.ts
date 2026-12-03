import "server-only";
import { sanitizeSearch } from "@/features/users/queries";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

export const ORDERS_PAGE_SIZE = 25;

export type OrderFilters = {
  q: string;
  status: Enums<"order_status"> | null;
  priority: Enums<"order_priority"> | null;
  assignee: "mine" | null;
  overdue: boolean;
  archived: boolean;
  page: number;
};

async function namesFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  customerIds: string[],
  profileIds: string[],
) {
  const [customers, profiles] = await Promise.all([
    customerIds.length
      ? supabase.from("customers").select("id, full_name").in("id", customerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    profileIds.length
      ? supabase.from("profiles").select("id, full_name, email").in("id", profileIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
  ]);
  return {
    customer: new Map((customers.data ?? []).map((c) => [c.id, c.full_name])),
    profile: new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email || ""])),
  };
}

export async function listOrders(f: OrderFilters, userId: string) {
  const supabase = await createClient();
  const from = (f.page - 1) * ORDERS_PAGE_SIZE;
  let query = supabase
    .from("orders")
    .select(
      "id, order_number, title, customer_id, status, priority, progress, due_date, assigned_to, total, remaining, created_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + ORDERS_PAGE_SIZE - 1);

  query = f.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const term = sanitizeSearch(f.q);
  if (term) query = query.or(`title.ilike.%${term}%,order_number.ilike.%${term}%`);
  if (f.status) query = query.eq("status", f.status);
  if (f.priority) query = query.eq("priority", f.priority);
  if (f.assignee === "mine") query = query.eq("assigned_to", userId);
  if (f.overdue) query = query.lt("due_date", todayInBaghdad()).not("status", "in", "(completed,cancelled)");

  const { data, count, error } = await query;
  if (error) throw new Error("orders_query_failed");
  const rows = data ?? [];
  const names = await namesFor(
    supabase,
    [...new Set(rows.map((r) => r.customer_id))],
    [...new Set(rows.map((r) => r.assigned_to).filter((v): v is string => Boolean(v)))],
  );
  return {
    rows: rows.map((r) => ({
      ...r,
      customer_name: names.customer.get(r.customer_id) ?? "—",
      assignee_name: r.assigned_to ? (names.profile.get(r.assigned_to) ?? "—") : null,
    })),
    total: count ?? 0,
  };
}
export type OrderListRow = Awaited<ReturnType<typeof listOrders>>["rows"][number];

export async function getOrder(id: string) {
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) return null;

  const [customer, service, items, history, quotations, tasks] = await Promise.all([
    supabase
      .from("customers")
      .select("id, full_name, customer_number, phone, profile_id")
      .eq("id", order.customer_id)
      .maybeSingle(),
    order.service_id
      ? supabase.from("services").select("id, name_ar, name_en, pricing_unit").eq("id", order.service_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("order_items").select("*").eq("order_id", id).order("sort_order").order("created_at"),
    supabase.from("order_status_history").select("*").eq("order_id", id).order("changed_at", { ascending: false }),
    supabase
      .from("quotations")
      .select("id, quotation_number, amount, deposit_amount, valid_until, notes, status, sent_at, responded_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("tasks")
      .select("id, title, status, priority, due_at, assigned_to")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const profileIds = [
    order.assigned_to,
    order.created_by,
    ...(history.data ?? []).map((h) => h.changed_by),
    ...(tasks.data ?? []).map((t) => t.assigned_to),
  ].filter((v): v is string => Boolean(v));
  const names = await namesFor(supabase, [], [...new Set(profileIds)]);

  return {
    order,
    customer: customer.data,
    service: service.data,
    items: items.data ?? [],
    history: history.data ?? [],
    tasks: tasks.data ?? [],
    quotations: (quotations.data ?? []).map((q) => ({
      ...q,
      amount: Number(q.amount),
      deposit_amount: Number(q.deposit_amount),
    })),
    profileName: (pid: string | null) => (pid ? (names.profile.get(pid) ?? "—") : null),
  };
}

export async function assignableStaff() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("assignable_staff");
  return (data ?? []).map((s) => ({ id: s.id, name: s.full_name || s.email, roles: s.roles }));
}
export type StaffOption = Awaited<ReturnType<typeof assignableStaff>>[number];

export async function defaultDepositPercent(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "orders.default_deposit_percent")
    .maybeSingle();
  const v = Number(data?.value);
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 50;
}
