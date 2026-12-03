import "server-only";
import { createClient } from "@/lib/supabase/server";

export type KeyAmount = { key: string; key_en?: string | null; amount?: number; count?: number; completed?: number };
export type FinanceReport = {
  revenue: number;
  refunded: number;
  expenses: number;
  payments_count: number;
  by_method: KeyAmount[];
  by_month: { month: string; revenue: number; expenses: number }[];
  expenses_by_category: KeyAmount[];
  receivables: number;
  invoices_outstanding: number;
  invoices_overdue: number;
};
export type OperationsReport = {
  created: number;
  completed: number;
  cancelled: number;
  open: number;
  billed: number;
  on_time_rate: number | null;
  avg_turnaround_days: number | null;
  by_status: KeyAmount[];
  by_service: KeyAmount[];
  by_assignee: KeyAmount[];
};

export async function financeReport(from: string, to: string): Promise<FinanceReport> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_finance", { p_from: from, p_to: to });
  if (error) throw new Error("report_failed");
  return data as unknown as FinanceReport;
}

export async function operationsReport(from: string, to: string): Promise<OperationsReport> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_operations", { p_from: from, p_to: to });
  if (error) throw new Error("report_failed");
  return data as unknown as OperationsReport;
}

export async function customerStatement(customerId: string) {
  const supabase = await createClient();
  const [{ data: customer }, { data: rows, error }] = await Promise.all([
    supabase.from("customers").select("id, full_name, customer_number").eq("id", customerId).maybeSingle(),
    supabase.rpc("customer_statement", { p_customer_id: customerId }),
  ]);
  if (error) throw new Error("report_failed");
  return {
    customer,
    rows: (rows ?? []).map((r) => ({
      ...r,
      debit: Number(r.debit),
      credit: Number(r.credit),
      balance: Number(r.balance),
    })),
  };
}
