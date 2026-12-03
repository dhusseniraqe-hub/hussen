import "server-only";
import { randomUUID } from "node:crypto";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { dbFail } from "@/lib/auth/guard";
import type { SessionContext } from "@/lib/auth/session";
import { expectedMime, extensionOf, MAX_UPLOAD_BYTES, sanitizeFileName } from "@/lib/files/policy";
import { sha256Hex, sniffFile } from "@/lib/files/sniff";
import { getMalwareScanner } from "@/lib/integrations/malware";
import { removeObject, setScanResult } from "@/lib/integrations/storage/admin-ops";
import type { createClient } from "@/lib/supabase/server";
import type { TablesInsert } from "@/types/database";

/*
 * Shared, area-aware upload pipeline used by both the admin ("office") and the
 * student portal ("portal"). The storage prefix is always derived server-side.
 */
type Supa = Awaited<ReturnType<typeof createClient>>;
export type UploadArea = "office" | "portal";

export function storagePrefix(session: SessionContext, area: UploadArea, documentId: string) {
  return area === "office"
    ? `${session.profile.office_id}/office/${documentId}/`
    : `${session.profile.office_id}/portal/${session.userId}/${documentId}/`;
}

export async function prepareUpload(
  supabase: Supa,
  session: SessionContext,
  area: UploadArea,
  opts: { documentId: string | null; newDocument?: TablesInsert<"documents">; fileName: string; size: number },
): Promise<ActionResult<{ documentId: string; path: string; token: string }>> {
  if (!expectedMime(opts.fileName)) return fail("type");
  if (opts.size <= 0 || opts.size > MAX_UPLOAD_BYTES) return fail("size");

  let documentId = opts.documentId;
  if (!documentId) {
    if (!opts.newDocument) return fail("invalid");
    const { data, error } = await supabase.from("documents").insert(opts.newDocument).select("id").single();
    if (error || !data) return dbFail(error);
    documentId = data.id;
  } else {
    // RLS: the caller must be able to see the document (owner for portal users).
    const { data } = await supabase.from("documents").select("id, owner_profile_id").eq("id", documentId).maybeSingle();
    if (!data || (area === "portal" && data.owner_profile_id !== session.userId)) return fail("forbidden");
  }

  const path = `${storagePrefix(session, area, documentId)}${randomUUID()}.${extensionOf(opts.fileName)}`;
  const { data: signed, error } = await supabase.storage.from("documents").createSignedUploadUrl(path);
  if (error || !signed) return fail("storage");
  return ok({ documentId, path, token: signed.token });
}

export async function finalizeUpload(
  supabase: Supa,
  session: SessionContext,
  area: UploadArea,
  opts: { documentId: string; path: string; fileName: string },
): Promise<ActionResult<{ versionId: string; version: number }>> {
  const prefix = storagePrefix(session, area, opts.documentId);
  if (!opts.path.startsWith(prefix) || opts.path.includes("..") || opts.path.slice(prefix.length).includes("/")) {
    return fail("forbidden");
  }

  const { data: blob, error: dlError } = await supabase.storage.from("documents").download(opts.path);
  if (dlError || !blob) return fail("storage");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const reject = async (code: string) => {
    await removeObject(opts.path);
    return fail(code);
  };

  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return reject("size");
  const fileName = sanitizeFileName(opts.fileName);
  const sniff = sniffFile(fileName, bytes);
  if (!sniff.ok) return reject(sniff.reason === "type" ? "type" : "mismatch");

  const verdict = await getMalwareScanner().scan(bytes);
  if (verdict === "infected") return reject("infected");

  const { data: rows, error } = await supabase.rpc("add_document_version", {
    p_document_id: opts.documentId,
    p_storage_path: opts.path,
    p_file_name: fileName,
    p_mime_type: sniff.mime,
    p_size_bytes: bytes.length,
    p_checksum: await sha256Hex(bytes),
  });
  const row = rows?.[0];
  if (error || !row) {
    await removeObject(opts.path);
    return dbFail(error);
  }
  await setScanResult(row.id, verdict);
  return ok({ versionId: row.id, version: row.version });
}
