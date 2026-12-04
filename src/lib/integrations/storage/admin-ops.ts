import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Enums } from "@/types/database";

/*
 * Narrow, privileged storage/document operations that API users must not be able
 * to perform themselves. Callers MUST have authorized the request first.
 */

/** Record the scanner's verdict (users can never self-certify a scan — see DB guard). */
export async function setScanResult(versionId: string, status: Enums<"scan_status">) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("document_versions")
    .update({ scan_status: status, scanned_at: new Date().toISOString() })
    .eq("id", versionId);
  if (error) throw new Error("scan_status_update_failed");
}

/** Remove an object that failed validation (best effort). */
export async function removeObject(path: string) {
  const admin = createAdminClient();
  await admin.storage.from("documents").remove([path]);
}

/** Append a download event to the audit log. */
export async function auditDownload(opts: { officeId: string; actorId: string; versionId: string; fileName: string }) {
  const admin = createAdminClient();
  await admin.from("audit_logs").insert({
    office_id: opts.officeId,
    actor_id: opts.actorId,
    action: "EXPORT",
    table_name: "document_versions",
    record_id: opts.versionId,
    new_data: { file_name: opts.fileName },
  });
}

/**
 * Sign a short-lived download URL. Callers MUST first prove visibility with an
 * RLS-scoped read of the document version (portal users cannot sign office-folder
 * paths themselves because storage policies limit them to their own folder).
 */
export async function signDownloadUrl(path: string, fileName: string, seconds = 60): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.storage.from("documents").createSignedUrl(path, seconds, { download: fileName });
  return data?.signedUrl ?? null;
}

/** Read a private object's bytes (server-side processing only, after the caller proved visibility via RLS). */
export async function downloadObject(path: string): Promise<Uint8Array | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("documents").download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}
