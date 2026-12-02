"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { expectedMime, extensionOf, MAX_UPLOAD_BYTES, sanitizeFileName } from "@/lib/files/policy";
import { sha256Hex, sniffFile } from "@/lib/files/sniff";
import { getMalwareScanner } from "@/lib/integrations/malware";
import { removeObject, setScanResult } from "@/lib/integrations/storage/admin-ops";
import { fieldErrors } from "@/lib/validation/auth";
import { documentMetaSchema } from "@/lib/validation/finance";

const fileInfo = z.object({
  fileName: z.string().min(1).max(255),
  size: z.number().int().positive(),
});

const prepareSchema = z.object({
  documentId: z.uuid().nullable(),
  meta: z.unknown().optional(),
  file: fileInfo,
});

/**
 * Step 1: validate metadata + declared file, create the document (if new) and a
 * short-lived signed upload URL for a server-chosen path. The browser uploads directly
 * to private storage, so large files never pass through the app server body limit.
 */
export async function prepareUploadAction(
  input: unknown,
): Promise<ActionResult<{ documentId: string; path: string; token: string }>> {
  const auth = await authorize("documents.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { file } = parsed.data;
  if (!expectedMime(file.fileName)) return fail("type");
  if (file.size > MAX_UPLOAD_BYTES) return fail("size");

  let documentId = parsed.data.documentId;
  if (!documentId) {
    const meta = documentMetaSchema.safeParse(parsed.data.meta);
    if (!meta.success) return fail("validation", fieldErrors(meta.error));
    const m = meta.data;
    const { data, error } = await auth.supabase
      .from("documents")
      .insert({
        title: m.title,
        category: m.category,
        visibility: m.visibility,
        description: m.description,
        tags: m.tags,
        order_id: m.orderId,
        customer_id: m.customerId,
        owner_profile_id: auth.session.userId,
      })
      .select("id")
      .single();
    if (error || !data) return dbFail(error);
    documentId = data.id;
  } else {
    const { data } = await auth.supabase.from("documents").select("id").eq("id", documentId).maybeSingle();
    if (!data) return fail("forbidden");
  }

  const path = `${auth.session.profile.office_id}/office/${documentId}/${randomUUID()}.${extensionOf(file.fileName)}`;
  const { data: signed, error: signError } = await auth.supabase.storage.from("documents").createSignedUploadUrl(path);
  if (signError || !signed) return fail("storage");
  return ok({ documentId, path, token: signed.token });
}

const finalizeSchema = z.object({
  documentId: z.uuid(),
  path: z.string().max(400),
  fileName: z.string().min(1).max(255),
  paymentId: z.uuid().nullable().optional(),
});

/**
 * Step 2: verify the uploaded object server-side (real type by magic bytes, size,
 * macros), hash it, scan it, then register the version. Rejected objects are deleted.
 */
export async function finalizeUploadAction(
  input: unknown,
): Promise<ActionResult<{ versionId: string; version: number }>> {
  const auth = await authorize("documents.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const v = parsed.data;
  const prefix = `${auth.session.profile.office_id}/office/${v.documentId}/`;
  if (!v.path.startsWith(prefix) || v.path.includes("..")) return fail("forbidden");

  const { data: blob, error: dlError } = await auth.supabase.storage.from("documents").download(v.path);
  if (dlError || !blob) return fail("storage");
  const bytes = new Uint8Array(await blob.arrayBuffer());

  const reject = async (code: string) => {
    await removeObject(v.path);
    return fail(code);
  };

  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return reject("size");
  const fileName = sanitizeFileName(v.fileName);
  const sniff = sniffFile(fileName, bytes);
  if (!sniff.ok) return reject(sniff.reason === "type" ? "type" : "mismatch");

  const verdict = await getMalwareScanner().scan(bytes);
  if (verdict === "infected") return reject("infected");

  const checksum = await sha256Hex(bytes);
  const { data: rows, error } = await auth.supabase.rpc("add_document_version", {
    p_document_id: v.documentId,
    p_storage_path: v.path,
    p_file_name: fileName,
    p_mime_type: sniff.mime,
    p_size_bytes: bytes.length,
    p_checksum: checksum,
  });
  const row = rows?.[0];
  if (error || !row) {
    await removeObject(v.path);
    return dbFail(error);
  }
  await setScanResult(row.id, verdict);

  if (v.paymentId) {
    await auth.supabase.from("payments").update({ receipt_document_id: v.documentId }).eq("id", v.paymentId);
    revalidatePath("/admin/payments");
  }
  revalidatePath("/admin/documents");
  revalidatePath(`/admin/documents/${v.documentId}`);
  return ok({ versionId: row.id, version: row.version });
}

export async function setDocumentArchivedAction(id: string, archived: boolean): Promise<ActionResult> {
  const auth = await authorize("documents.delete");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("documents")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/admin/documents");
  revalidatePath(`/admin/documents/${id}`);
  return ok();
}
