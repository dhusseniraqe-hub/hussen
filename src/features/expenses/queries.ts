import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listExpenses(opts: { from: string; to: string; category: string | null }) {
  const supabase = await createClient();
  let query = supabase
    .from("expenses")
    .select("id, category, description, amount, expense_date, paid_to, payment_method, employee_id, salary_period")
    .gte("expense_date", opts.from)
    .lte("expense_date", opts.to)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (opts.category) query = query.eq("category", opts.category);
  const { data, error } = await query;
  if (error) throw new Error("expenses_query_failed");
  const rows = data ?? [];
  return { rows, total: rows.reduce((s, r) => s + Number(r.amount), 0) };
}
export type ExpenseRow = Awaited<ReturnType<typeof listExpenses>>["rows"][number];
