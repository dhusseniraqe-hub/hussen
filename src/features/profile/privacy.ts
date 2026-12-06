import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;

/**
 * Everything BAHITH stores about the signed-in person, read with THEIR client
 * (RLS still applies) and filtered by explicit ownership — so a staff member's
 * export contains their own records, not their office's. Staff-only columns
 * (customer internal notes, internal chat notes) are not personal data of the
 * requester and are excluded. AI prompts/answers are never stored, so ai_usage
 * holds only counters.
 */
export async function collectPersonalData(supabase: Db, userId: string) {
  const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as T;
  };
  const inList = (ids: string[]) => (ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);

  const profile = must(
    await supabase
      .from("profiles")
      .select(
        "id, full_name, email, phone, locale, account_type, academic_level, university_id, department_id, created_at, updated_at, deletion_requested_at",
      )
      .eq("id", userId)
      .maybeSingle(),
  );
  const customers = must(await supabase.rpc("my_customer_records"));
  const customerIds = inList(customers.map((c) => c.id));
  const orders = must(
    await supabase
      .from("orders")
      .select(
        "id, order_number, title, details, academic_level, pages, language, order_date, due_date, delivered_at, status, progress, total, amount_paid, remaining, currency, created_at",
      )
      .in("customer_id", customerIds),
  );
  const orderIds = inList(orders.map((o) => o.id));

  const [
    messages,
    quotations,
    documents,
    invoices,
    payments,
    notifications,
    projects,
    references,
    subscriptions,
    aiUsage,
    readyResearchPurchases,
  ] = await Promise.all([
    supabase
      .from("messages")
      .select("id, order_id, sender_id, body, created_at, read_at")
      .in("order_id", orderIds)
      .eq("is_internal", false),
    supabase
      .from("quotations")
      .select(
        "id, quotation_number, order_id, amount, deposit_amount, currency, valid_until, status, sent_at, responded_at",
      )
      .in("order_id", orderIds),
    supabase
      .from("documents")
      .select("id, title, description, category, current_version, ai_processing_consent, created_at")
      .eq("owner_profile_id", userId),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, order_id, issue_date, due_date, total, amount_paid, balance, currency, status, created_at",
      )
      .or(`profile_id.eq.${userId},customer_id.in.(${customerIds.join(",")})`),
    supabase
      .from("payments")
      .select(
        "id, payment_number, invoice_id, order_id, amount, currency, method, purpose, status, paid_at, created_at",
      )
      .or(`payer_profile_id.eq.${userId},customer_id.in.(${customerIds.join(",")})`),
    supabase
      .from("notifications")
      .select("id, type, title, body, link, read_at, created_at")
      .eq("recipient_id", userId),
    supabase
      .from("research_projects")
      .select("id, title, description, field, status, created_at")
      .eq("owner_id", userId),
    supabase
      .from("saved_references")
      .select("id, project_id, doi, title, csl_json, notes, tags, verified, created_at")
      .eq("owner_id", userId),
    supabase
      .from("subscriptions")
      .select("id, plan_id, status, billing_period, current_period_start, current_period_end, created_at")
      .eq("profile_id", userId),
    supabase.from("ai_usage").select("tool, input_tokens, output_tokens, status, created_at").eq("profile_id", userId),
    supabase
      .from("ready_research_purchases")
      .select("id, ready_research_id, invoice_id, price_paid, created_at")
      .eq("profile_id", userId),
  ]);

  // Support chat: only the user's own conversation (staff can see others', so filter by owner).
  const supportConversations = must(
    await supabase.from("support_conversations").select("id, status, created_at").eq("profile_id", userId),
  );
  const supportMessages = must(
    await supabase
      .from("support_messages")
      .select("id, conversation_id, from_staff, sender_name, body, created_at, read_at")
      .in("conversation_id", inList(supportConversations.map((c) => c.id))),
  );

  return {
    format: "bahith-personal-data/1",
    exportedAt: new Date().toISOString(),
    note: "Files themselves are not embedded; download them from the portal's Files page.",
    profile,
    customerRecords: customers,
    orders,
    messages: must(messages),
    quotations: must(quotations),
    documents: must(documents),
    invoices: must(invoices),
    payments: must(payments),
    notifications: must(notifications),
    researchProjects: must(projects),
    savedReferences: must(references),
    subscriptions: must(subscriptions),
    aiUsage: must(aiUsage),
    readyResearchPurchases: must(readyResearchPurchases),
    supportConversations,
    supportMessages,
  };
}
