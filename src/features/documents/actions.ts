"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { documentMetaSchema } from "@/lib/validation/finance";
import { finalizeUpload, prepareUpload } from "./upload-core";

const prepareSchema = z.object({
  documentId: z.uuid().nullable(),
  meta: z.unknown().optional(),
  file: z.object({ fileName: z.string().min(1).max(255), size: z.number().int().positive() }),
});

/** Step 1 (staff): create the document if new and issue a signed upload URL for a server-chosen path. */
export async function prepareUploadAction(
  input: unknown,
): Promise<ActionResult<{ documentId: string; path: string; token: string }>> {
  const auth = await authorize("documents.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  let newDocument;
  if (!parsed.data.documentId) {
    const meta = documentMetaSchema.safeParse(parsed.data.meta);
    if (!meta.success) return fail("validation", fieldErrors(meta.error));
    const m = meta.data;
    newDocument = {
      title: m.title,
      category: m.category,
      visibility: m.visibility,
      description: m.description,
      tags: m.tags,
      order_id: m.orderId,
      customer_id: m.customerId,
      owner_profile_id: auth.session.userId,
    };
  }
  return prepareUpload(auth.supabase, auth.session, "office", {
    documentId: parsed.data.documentId,
    newDocument,
    fileName: parsed.data.file.fileName,
    size: parsed.data.file.size,
  });
}

const finalizeSchema = z.object({
  documentId: z.uuid(),
  path: z.string().max(400),
  fileName: z.string().min(1).max(255),
  paymentId: z.uuid().nullable().optional(),
});

/** Step 2 (staff): verify bytes, scan, register the version. Rejected objects are deleted. */
export async function finalizeUploadAction(
  input: unknown,
): Promise<ActionResult<{ versionId: string; version: number }>> {
  const auth = await authorize("documents.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const v = parsed.data;
  const res = await finalizeUpload(auth.supabase, auth.session, "office", v);
  if (!res.ok) return res;
  if (v.paymentId) {
    await auth.supabase.from("payments").update({ receipt_document_id: v.documentId }).eq("id", v.paymentId);
    revalidatePath("/admin/payments");
  }
  revalidatePath("/admin/documents");
  revalidatePath(`/admin/documents/${v.documentId}`);
  return res;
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
