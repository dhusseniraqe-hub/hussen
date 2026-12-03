import "server-only";
import { sanitizeSearch } from "@/features/users/queries";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

export const FINANCE_PAGE_SIZE = 25;

type Supa = Awaited<ReturnType<typeof createClient>>;

async function customerNames(supabase: Supa, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from("customers").select("id, full_name").in("id", unique);
  return new Map((data ?? []).map((c) => [c.id, c.full_name]));
}

/** Portal account names (subscription invoices/payments have no customer record). */
async function profileNames(supabase: Supa, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", unique);
  return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email || "—"]));
}

async function orderNumbers(supabase: Supa, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from("orders").select("id, order_number").in("id", unique);
  return new Map((data ?? []).map((o) => [o.id, o.order_number ?? ""]));
}

export async function listInvoices(opts: { filter: "all" | "open" | "overdue"; q: string; page: number }) {
  const supabase = await createClient();
  const from = (opts.page - 1) * FINANCE_PAGE_SIZE;
  let query = supabase
    .from("invoices")
    .select(
      "id, invoice_number, customer_id, profile_id, order_id, issue_date, due_date, total, amount_paid, balance, status",
      {
        count: "exact",
      },
    )
    .order("issue_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, from + FINANCE_PAGE_SIZE - 1);
  if (opts.filter !== "all") query = query.in("status", ["issued", "partially_paid"]);
  if (opts.filter === "overdue") query = query.lt("due_date", todayInBaghdad());
  const term = sanitizeSearch(opts.q);
  if (term) query = query.ilike("invoice_number", `%${term}%`);
  const { data, count, error } = await query;
  if (error) throw new Error("invoices_query_failed");
  const rows = data ?? [];
  const names = await customerNames(
    supabase,
    rows.map((r) => r.customer_id),
  );
  const people = await profileNames(
    supabase,
    rows.filter((r) => !r.customer_id).map((r) => r.profile_id),
  );
  const orders = await orderNumbers(
    supabase,
    rows.map((r) => r.order_id),
  );
  return {
    rows: rows.map((r) => ({
      ...r,
      customer_name: r.customer_id ? (names.get(r.customer_id) ?? "—") : (people.get(r.profile_id ?? "") ?? "—"),
      order_number: r.order_id ? (orders.get(r.order_id) ?? null) : null,
    })),
    total: count ?? 0,
  };
}

export async function getInvoice(id: string) {
  const supabase = await createClient();
  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", id).maybeSingle();
  if (!invoice) return null;
  const paymentsQuery = supabase
    .from("payments")
    .select(
      "id, payment_number, amount, method, purpose, status, paid_at, provider_reference, receipt_document_id, created_at",
    )
    .order("created_at", { ascending: true });
  const [customer, order, payments, settings] = await Promise.all([
    invoice.customer_id
      ? supabase
          .from("customers")
          .select("id, full_name, customer_number, phone, email")
          .eq("id", invoice.customer_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    invoice.order_id
      ? supabase.from("orders").select("id, order_number, title").eq("id", invoice.order_id).maybeSingle()
      : Promise.resolve({ data: null }),
    invoice.order_id
      ? paymentsQuery.or(`invoice_id.eq.${invoice.id},order_id.eq.${invoice.order_id}`)
      : paymentsQuery.eq("invoice_id", invoice.id),
    supabase.from("settings").select("key, value").like("key", "office.%"),
  ]);
  const office = Object.fromEntries(
    (settings.data ?? []).map((s) => [s.key, typeof s.value === "string" ? s.value : ""]),
  );
  return { invoice, customer: customer.data, order: order.data, payments: payments.data ?? [], office };
}

export async function listPayments(opts: { status: Enums<"payment_status"> | null; q: string; page: number }) {
  const supabase = await createClient();
  const from = (opts.page - 1) * FINANCE_PAGE_SIZE;
  let query = supabase
    .from("payments")
    .select(
      "id, payment_number, customer_id, payer_profile_id, order_id, invoice_id, amount, method, purpose, status, paid_at, provider_reference, receipt_document_id, created_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + FINANCE_PAGE_SIZE - 1);
  if (opts.status) query = query.eq("status", opts.status);
  const term = sanitizeSearch(opts.q);
  if (term) query = query.or(`payment_number.ilike.%${term}%,provider_reference.ilike.%${term}%`);
  const { data, count, error } = await query;
  if (error) throw new Error("payments_query_failed");
  const rows = data ?? [];
  const names = await customerNames(
    supabase,
    rows.map((r) => r.customer_id),
  );
  const people = await profileNames(
    supabase,
    rows.filter((r) => !r.customer_id).map((r) => r.payer_profile_id),
  );
  const orders = await orderNumbers(
    supabase,
    rows.map((r) => r.order_id),
  );
  return {
    rows: rows.map((r) => ({
      ...r,
      customer_name: r.customer_id ? (names.get(r.customer_id) ?? "—") : (people.get(r.payer_profile_id ?? "") ?? "—"),
      order_number: r.order_id ? (orders.get(r.order_id) ?? null) : null,
    })),
    total: count ?? 0,
  };
}
export type PaymentRow = Awaited<ReturnType<typeof listPayments>>["rows"][number];

export async function orderFinance(orderId: string) {
  const supabase = await createClient();
  const [payments, invoice] = await Promise.all([
    supabase
      .from("payments")
      .select(
        "id, payment_number, amount, method, purpose, status, paid_at, provider_reference, receipt_document_id, created_at",
      )
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    supabase
      .from("invoices")
      .select("id, invoice_number, status")
      .eq("order_id", orderId)
      .neq("status", "void")
      .maybeSingle(),
  ]);
  return { payments: payments.data ?? [], invoice: invoice.data };
}
