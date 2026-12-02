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
