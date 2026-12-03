import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const kpiSchema = z.object({
  customers_total: z.coerce.number(),
  customers_new_30d: z.coerce.number(),
  orders_total: z.coerce.number(),
  orders_open: z.coerce.number(),
  orders_overdue: z.coerce.number(),
  orders_completed_30d: z.coerce.number(),
  revenue_30d: z.coerce.number(),
  expenses_30d: z.coerce.number(),
  receivables: z.coerce.number(),
});

export type DashboardKpis = z.infer<typeof kpiSchema>;
export type SeriesPoint = { day: string; revenue: number; expenses: number };
export type StatusCount = { status: string; total: number };

/** All figures come from SECURITY INVOKER RPCs, so they respect the caller's RLS scope. */
export async function loadDashboard() {
  const supabase = await createClient();
  const [kpis, series, statuses] = await Promise.all([
    supabase.rpc("dashboard_kpis"),
    supabase.rpc("dashboard_revenue_series", { p_days: 30 }),
    supabase.rpc("orders_by_status"),
  ]);
  if (kpis.error || series.error || statuses.error) {
    throw new Error("dashboard_query_failed");
  }
  return {
    kpis: kpiSchema.parse(kpis.data),
    series: (series.data ?? []).map((p) => ({ day: p.day, revenue: Number(p.revenue), expenses: Number(p.expenses) })),
    statuses: (statuses.data ?? []).map((s) => ({ status: s.status, total: Number(s.total) })),
  };
}
