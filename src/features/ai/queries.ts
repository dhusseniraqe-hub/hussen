import "server-only";
import { aiStatus } from "@/lib/ai";
import { AI_EXTRACTABLE_MIME } from "@/lib/ai/extract";
import { createClient } from "@/lib/supabase/server";

export type AIQuota = { used: number; limit: number; plan: string | null };

export async function aiOverview(): Promise<{ status: ReturnType<typeof aiStatus>; quota: AIQuota }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("ai_quota");
  const q = (data ?? {}) as { used?: number; limit?: number; plan?: string | null };
  return {
    status: aiStatus(),
    quota: { used: Number(q.used ?? 0), limit: Number(q.limit ?? 0), plan: q.plan ?? null },
  };
}

const DOC_COLS =
  "id, title, ai_processing_consent, ai_status, ai_error, ai_processed_at, current_version, created_at, document_versions(id, version, file_name, mime_type, scan_status, size_bytes)";

type VersionRow = {
  id: string;
  version: number;
  file_name: string;
  mime_type: string;
  scan_status: string;
  size_bytes: number;
};

function withCurrent<T extends { current_version: number; document_versions: VersionRow[] }>(d: T) {
  const current = d.document_versions.find((v) => v.version === d.current_version) ?? null;
  return {
    ...d,
    current,
    extractable: Boolean(current && Object.values<string>(AI_EXTRACTABLE_MIME).includes(current.mime_type)),
  };
}

/** The student's own personal documents (not attached to orders) — the AI library. */
export async function myAIDocuments(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("documents")
    .select(DOC_COLS)
    .eq("owner_profile_id", userId)
    .is("order_id", null)
    .is("archived_at", null)
    .neq("category", "receipt")
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []).map((d) => withCurrent(d as typeof d & { document_versions: VersionRow[] }));
}

export async function myAIDocument(userId: string, id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("documents")
    .select(DOC_COLS)
    .eq("id", id)
    .eq("owner_profile_id", userId)
    .maybeSingle();
  return data ? withCurrent(data as typeof data & { document_versions: VersionRow[] }) : null;
}
