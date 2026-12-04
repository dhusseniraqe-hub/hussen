import "server-only";
import { createClient } from "@/lib/supabase/server";

const PUBLIC_COLUMNS =
  "id, title, field, academic_level, language, pages, summary, table_of_contents, price, created_at" as const;

type PublicRow = { summary: string | null; price: number | null };
/** Published rows always have a summary and price (DB check); narrow the types for the UI. */
function published<T extends PublicRow>(r: T): T & { summary: string; price: number } {
  return { ...r, summary: r.summary ?? "", price: Number(r.price ?? 0) };
}

/** Published catalogue (anyone). Never blocks a public page on a slow backend. */
export async function listPublishedReadyResearch(opts: { q?: string; limit?: number } = {}) {
  try {
    const supabase = await createClient();
    let query = supabase
      .from("ready_research")
      .select(PUBLIC_COLUMNS)
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(opts.limit ?? 60)
      .abortSignal(AbortSignal.timeout(2500));
    const q = opts.q?.trim().replace(/[%_,()]/g, " ");
    if (q) query = query.or(`title.ilike.%${q}%,field.ilike.%${q}%`);
    const { data } = await query;
    return (data ?? []).map(published);
  } catch {
    return [];
  }
}

export async function getPublishedReadyResearch(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ready_research")
    .select(PUBLIC_COLUMNS)
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();
  return data ? published(data) : null;
}

/** Signed-in student's state for one item: owned, or an open invoice (with pending payments). */
export async function myReadyResearchState(itemId: string, userId: string) {
  const supabase = await createClient();
  const [{ data: purchase }, { data: invoice }] = await Promise.all([
    supabase
      .from("ready_research_purchases")
      .select("id, created_at")
      .eq("ready_research_id", itemId)
      .eq("profile_id", userId)
      .maybeSingle(),
    supabase
      .from("invoices")
      .select("id, invoice_number, balance, status")
      .eq("ready_research_id", itemId)
      .eq("profile_id", userId)
      .in("status", ["issued", "partially_paid"])
      .maybeSingle(),
  ]);
  let pending = 0;
  if (invoice) {
    const { data } = await supabase
      .from("payments")
      .select("amount")
      .eq("invoice_id", invoice.id)
      .eq("status", "pending");
    pending = (data ?? []).reduce((s, p) => s + Number(p.amount), 0);
  }
  return { owned: Boolean(purchase), invoice: invoice ? { ...invoice, pending } : null };
}

/** The student's purchases and open purchase invoices (portal "my research"). */
export async function myReadyResearch(userId: string) {
  const supabase = await createClient();
  const [{ data: purchases }, { data: invoices }] = await Promise.all([
    supabase
      .from("ready_research_purchases")
      .select("id, created_at, price_paid, ready_research (id, title, field, pages, language)")
      .eq("profile_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("id, invoice_number, balance, status, ready_research (id, title)")
      .eq("profile_id", userId)
      .not("ready_research_id", "is", null)
      .in("status", ["issued", "partially_paid"])
      .order("created_at", { ascending: false }),
  ]);
  const open = invoices ?? [];
  const pendingByInvoice = new Map<string, number>();
  if (open.length > 0) {
    const { data } = await supabase
      .from("payments")
      .select("invoice_id, amount")
      .in(
        "invoice_id",
        open.map((i) => i.id),
      )
      .eq("status", "pending");
    for (const p of data ?? []) {
      if (p.invoice_id)
        pendingByInvoice.set(p.invoice_id, (pendingByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount));
    }
  }
  return {
    purchases: purchases ?? [],
    openInvoices: open.map((i) => ({ ...i, pending: pendingByInvoice.get(i.id) ?? 0 })),
  };
}

// ------------------------------------------------------------------ admin
export async function listReadyResearchAdmin() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ready_research")
    .select("id, title, field, price, pages, is_published, document_id, created_at, ready_research_purchases (count)")
    .order("created_at", { ascending: false });
  if (error) throw new Error("ready_research_query_failed");
  return (data ?? []).map((r) => ({
    ...r,
    sales: (r.ready_research_purchases as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

export async function getReadyResearchAdmin(id: string) {
  const supabase = await createClient();
  const { data: item } = await supabase.from("ready_research").select("*").eq("id", id).maybeSingle();
  if (!item) return null;
  const [{ data: file }, { count }] = await Promise.all([
    supabase.rpc("ready_research_file", { p_id: id }),
    supabase.from("ready_research_purchases").select("id", { count: "exact", head: true }).eq("ready_research_id", id),
  ]);
  return { item, file: file?.[0] ?? null, sales: count ?? 0 };
}
