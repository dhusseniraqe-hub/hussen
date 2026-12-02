import "server-only";
import { createClient } from "@/lib/supabase/server";

/*
 * Portal read models. All queries run with the student's JWT, so RLS limits
 * results to their own customer record, orders, documents and payments.
 */

export async function portalServices() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("services")
    .select(
      "id, slug, category, name_ar, name_en, description_ar, description_en, pricing_unit, base_price, estimated_days",
    )
    .eq("is_public", true)
    .eq("is_active", true)
    .order("sort_order");
  return data ?? [];
}
export type PortalService = Awaited<ReturnType<typeof portalServices>>[number];

export async function serviceBySlug(slug: string) {
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("services")
    .select(
      "id, slug, category, name_ar, name_en, description_ar, description_en, pricing_unit, base_price, estimated_days",
    )
    .eq("slug", slug)
    .eq("is_public", true)
    .eq("is_active", true)
    .maybeSingle();
  return data;
}

export async function myOrders() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select(
      "id, order_number, title, status, progress, due_date, total, remaining, estimated_price, service_id, created_at",
    )
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
}
export type MyOrder = Awaited<ReturnType<typeof myOrders>>[number];

export async function myOrder(id: string) {
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) return null;
  const [history, quotations, documents, payments, invoice, service] = await Promise.all([
    supabase
      .from("order_status_history")
      .select("id, to_status, note, changed_at")
      .eq("order_id", id)
      .order("changed_at"),
    supabase
      .from("quotations")
      .select("id, quotation_number, amount, deposit_amount, valid_until, notes, status, sent_at, responded_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("documents")
      .select("id, title, category, owner_profile_id, created_at")
      .eq("order_id", id)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select("id, payment_number, amount, method, purpose, status, paid_at, provider_reference, created_at")
      .eq("order_id", id)
      .order("created_at"),
    supabase
      .from("invoices")
      .select("id, invoice_number, total, balance, status")
      .eq("order_id", id)
      .neq("status", "void")
      .maybeSingle(),
    order.service_id
      ? supabase.from("services").select("name_ar, name_en").eq("id", order.service_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const docIds = (documents.data ?? []).map((d) => d.id);
  const { data: versions } = docIds.length
    ? await supabase
        .from("document_versions")
        .select("id, document_id, version, file_name, size_bytes, scan_status, created_at")
        .in("document_id", docIds)
        .order("version", { ascending: false })
    : {
        data: [] as {
          id: string;
          document_id: string;
          version: number;
          file_name: string;
          size_bytes: number;
          scan_status: string;
          created_at: string;
        }[],
      };
  const latest = new Map<string, NonNullable<typeof versions>[number]>();
  for (const v of versions ?? []) if (!latest.has(v.document_id)) latest.set(v.document_id, v);

  return {
    order,
    service: service.data,
    history: history.data ?? [],
    quotations: (quotations.data ?? []).map((q) => ({
      ...q,
      amount: Number(q.amount),
      deposit_amount: Number(q.deposit_amount),
    })),
    documents: (documents.data ?? []).map((d) => ({ ...d, latest: latest.get(d.id) ?? null })),
    payments: payments.data ?? [],
    invoice: invoice.data,
  };
}

export async function myInvoices() {
  const supabase = await createClient();
  const [invoices, payments] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_number, order_id, issue_date, due_date, total, amount_paid, balance, status")
      .neq("status", "void")
      .order("issue_date", { ascending: false }),
    supabase
      .from("payments")
      .select("id, payment_number, order_id, amount, method, purpose, status, paid_at, provider_reference, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  return { invoices: invoices.data ?? [], payments: payments.data ?? [] };
}

export async function portalDashboard() {
  const supabase = await createClient();
  const [orders, quotations] = await Promise.all([
    myOrders(),
    supabase.from("quotations").select("id, order_id").eq("status", "sent"),
  ]);
  const active = orders.filter((o) => o.status !== "completed" && o.status !== "cancelled");
  return {
    orders,
    activeCount: active.length,
    quotationsToReview: quotations.data?.length ?? 0,
    awaitingPayment: orders.filter((o) => o.status === "awaiting_payment").length,
    completedCount: orders.filter((o) => o.status === "completed").length,
  };
}
