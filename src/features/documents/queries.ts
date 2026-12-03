import "server-only";
import { sanitizeSearch } from "@/features/users/queries";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

export const DOCUMENTS_PAGE_SIZE = 25;

export async function listDocuments(opts: {
  q: string;
  category: Enums<"document_category"> | null;
  archived: boolean;
  orderId?: string;
  customerId?: string;
  page: number;
}) {
  const supabase = await createClient();
  const from = (opts.page - 1) * DOCUMENTS_PAGE_SIZE;
  let query = supabase
    .from("documents")
    .select(
      "id, title, category, tags, visibility, order_id, customer_id, current_version, archived_at, created_at, updated_at",
      {
        count: "exact",
      },
    )
    .order("updated_at", { ascending: false })
    .range(from, from + DOCUMENTS_PAGE_SIZE - 1);
  query = opts.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (opts.category) query = query.eq("category", opts.category);
  if (opts.orderId) query = query.eq("order_id", opts.orderId);
  if (opts.customerId) query = query.eq("customer_id", opts.customerId);
  const term = sanitizeSearch(opts.q);
  if (term) query = query.or(`title.ilike.%${term}%,tags.cs.{${term.toLowerCase()}}`);
  const { data, count, error } = await query;
  if (error) throw new Error("documents_query_failed");
  return { rows: data ?? [], total: count ?? 0 };
}
export type DocumentRow = Awaited<ReturnType<typeof listDocuments>>["rows"][number];

export async function getDocument(id: string) {
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("*").eq("id", id).maybeSingle();
  if (!doc) return null;
  const [versions, order, customer] = await Promise.all([
    supabase
      .from("document_versions")
      .select(
        "id, version, file_name, mime_type, size_bytes, scan_status, scanned_at, uploaded_by, checksum_sha256, created_at",
      )
      .eq("document_id", id)
      .order("version", { ascending: false }),
    doc.order_id
      ? supabase.from("orders").select("id, order_number, title").eq("id", doc.order_id).maybeSingle()
      : Promise.resolve({ data: null }),
    doc.customer_id
      ? supabase.from("customers").select("id, full_name").eq("id", doc.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const uploaderIds = [
    ...new Set((versions.data ?? []).map((v) => v.uploaded_by).filter((v): v is string => Boolean(v))),
  ];
  const { data: people } = uploaderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", uploaderIds)
    : { data: [] as { id: string; full_name: string }[] };
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  return {
    doc,
    versions: (versions.data ?? []).map((v) => ({
      ...v,
      uploader_name: v.uploaded_by ? (name.get(v.uploaded_by) ?? null) : null,
    })),
    order: order.data,
    customer: customer.data,
  };
}
