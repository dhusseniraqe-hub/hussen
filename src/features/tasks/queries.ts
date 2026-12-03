import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

export const TASKS_PAGE_SIZE = 30;

export async function listTasks(opts: {
  scope: "mine" | "all";
  status: Enums<"task_status"> | "open" | null;
  userId: string;
  page: number;
}) {
  const supabase = await createClient();
  const from = (opts.page - 1) * TASKS_PAGE_SIZE;
  let query = supabase
    .from("tasks")
    .select(
      "id, title, description, status, priority, due_at, assigned_to, order_id, rating, completed_at, created_at",
      {
        count: "exact",
      },
    )
    .order("due_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .range(from, from + TASKS_PAGE_SIZE - 1);
  if (opts.scope === "mine") query = query.eq("assigned_to", opts.userId);
  if (opts.status === "open") query = query.in("status", ["todo", "in_progress", "blocked"]);
  else if (opts.status) query = query.eq("status", opts.status);

  const { data, count, error } = await query;
  if (error) throw new Error("tasks_query_failed");
  const rows = data ?? [];

  const profileIds = [...new Set(rows.map((r) => r.assigned_to).filter((v): v is string => Boolean(v)))];
  const orderIds = [...new Set(rows.map((r) => r.order_id).filter((v): v is string => Boolean(v)))];
  const [profiles, orders] = await Promise.all([
    profileIds.length
      ? supabase.from("profiles").select("id, full_name, email").in("id", profileIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
    orderIds.length
      ? supabase.from("orders").select("id, order_number").in("id", orderIds)
      : Promise.resolve({ data: [] as { id: string; order_number: string | null }[] }),
  ]);
  const pName = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email || ""]));
  const oNum = new Map((orders.data ?? []).map((o) => [o.id, o.order_number]));

  return {
    rows: rows.map((r) => ({
      ...r,
      assignee_name: r.assigned_to ? (pName.get(r.assigned_to) ?? null) : null,
      order_number: r.order_id ? (oNum.get(r.order_id) ?? null) : null,
    })),
    total: count ?? 0,
  };
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>["rows"][number];

/** Open orders for the task form's order picker. */
export async function openOrderOptions() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, order_number, title")
    .not("status", "in", "(completed,cancelled)")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []).map((o) => ({ id: o.id, label: `${o.order_number} — ${o.title}` }));
}
export type OrderOption = Awaited<ReturnType<typeof openOrderOptions>>[number];
