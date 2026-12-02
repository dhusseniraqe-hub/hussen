import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listEmployees() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .select("id, full_name, job_title, phone, email, hire_date, base_salary, profile_id, is_active")
    .order("is_active", { ascending: false })
    .order("full_name");
  if (error) throw new Error("employees_query_failed");
  return data ?? [];
}

export async function getEmployee(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("employees").select("*").eq("id", id).maybeSingle();
  return data;
}

export async function staffWorkload(days = 30) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_workload", { p_days: days });
  if (error) throw new Error("workload_query_failed");
  return (data ?? []).map((r) => ({
    ...r,
    open_orders: Number(r.open_orders),
    overdue_orders: Number(r.overdue_orders),
    completed_orders: Number(r.completed_orders),
    open_tasks: Number(r.open_tasks),
    done_tasks: Number(r.done_tasks),
    on_time_rate: r.on_time_rate === null ? null : Number(r.on_time_rate),
    avg_rating: r.avg_rating === null ? null : Number(r.avg_rating),
  }));
}
