import "server-only";
import { downloadObject } from "@/lib/integrations/storage/admin-ops";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type FileReadResult =
  | { ok: true; bytes: Uint8Array; fileName: string }
  | { ok: false; error: "notFound" | "wordOnly" | "scan" | "storage" };

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Bytes of an office document's current version, for catalogue staff.
 * Visibility is proven with the caller's RLS-scoped client first; only then is the
 * private object read server-side (storage admin-ops).
 */
export async function readOfficeWordFile(supabase: Supa, documentId: string): Promise<FileReadResult> {
  const { data: doc } = await supabase
    .from("documents")
    .select("id, current_version, archived_at")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.archived_at || doc.current_version < 1) return { ok: false, error: "notFound" };
  const { data: version } = await supabase
    .from("document_versions")
    .select("storage_path, file_name, mime_type, scan_status")
    .eq("document_id", doc.id)
    .eq("version", doc.current_version)
    .maybeSingle();
  if (!version) return { ok: false, error: "notFound" };
  if (version.mime_type !== DOCX) return { ok: false, error: "wordOnly" };
  if (version.scan_status !== "clean" && version.scan_status !== "skipped") return { ok: false, error: "scan" };

  const bytes = await downloadObject(version.storage_path);
  if (!bytes) return { ok: false, error: "storage" };
  return { ok: true, bytes, fileName: version.file_name };
}
