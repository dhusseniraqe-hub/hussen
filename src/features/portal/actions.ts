"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import {
  quotationResponseSchema,
  receiptPaymentSchema,
  revisionSchema,
  serviceRequestSchema,
} from "@/lib/validation/portal";
import { finalizeUpload, prepareUpload } from "@/features/documents/upload-core";

/*
 * Student portal actions. Every mutation goes through a SECURITY DEFINER RPC that
 * re-checks portal access and ownership in the database.
 */

function revalidateOrder(orderId: string) {
  revalidatePath("/portal");
  revalidatePath("/portal/orders");
  revalidatePath(`/portal/orders/${orderId}`);
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function submitRequestAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = serviceRequestSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { data, error } = await auth.supabase.rpc("portal_submit_request", {
    p_service_id: v.serviceId,
    p_title: v.title,
    p_details: v.details,
    ...(v.academicLevel ? { p_academic_level: v.academicLevel } : {}),
    ...(v.pages ? { p_pages: v.pages } : {}),
    ...(v.language ? { p_language: v.language } : {}),
    ...(v.dueDate ? { p_due_date: v.dueDate } : {}),
    p_urgent: v.urgent,
  });
  if (error || !data) {
    if (error?.code === "53400") return fail("tooMany");
    return dbFail(error);
  }
  revalidatePath("/portal/orders");
  return ok({ id: data });
}

export async function respondQuotationAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = quotationResponseSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data: q } = await auth.supabase
    .from("quotations")
    .select("order_id")
    .eq("id", parsed.data.quotationId)
    .maybeSingle();
  const { error } = await auth.supabase.rpc("portal_respond_quotation", {
    p_quotation_id: parsed.data.quotationId,
    p_accept: parsed.data.accept,
    ...(parsed.data.note ? { p_note: parsed.data.note } : {}),
  });
  if (error) return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  if (q?.order_id) revalidateOrder(q.order_id);
  return ok();
}

export async function requestRevisionAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = revisionSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const { error } = await auth.supabase.rpc("portal_request_revision", {
    p_order_id: parsed.data.orderId,
    p_note: parsed.data.note,
  });
  if (error) return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  revalidateOrder(parsed.data.orderId);
  return ok();
}

export async function submitReceiptPaymentAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = receiptPaymentSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.rpc("portal_submit_payment", {
    p_order_id: v.orderId,
    p_amount: v.amount,
    p_method: v.method,
    p_reference: v.reference,
    p_document_id: v.documentId,
    p_idempotency_key: v.idempotencyKey,
  });
  if (error) {
    if (error.code === "23505") return fail("duplicate");
    if (error.code === "23514") return fail("exceeds");
    return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  }
  revalidateOrder(v.orderId);
  revalidatePath("/portal/invoices");
  return ok();
}

// ------------------------------------------------------------------ uploads
const portalPrepareSchema = z.object({
  // null → a personal document (e.g. for the AI tools), not attached to an order
  orderId: z.uuid().nullable().default(null),
  title: z.string().trim().min(1).max(300),
  category: z.enum(["assignment", "research", "thesis", "presentation", "reference", "receipt", "other"]),
  file: z.object({ fileName: z.string().min(1).max(255), size: z.number().int().positive() }),
});

export async function preparePortalUploadAction(
  input: unknown,
): Promise<ActionResult<{ documentId: string; path: string; token: string }>> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = portalPrepareSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const v = parsed.data;
  return prepareUpload(auth.supabase, auth.session, "portal", {
    documentId: null,
    // documents_guard_portal (DB) verifies the order belongs to this student.
    newDocument: {
      title: v.title,
      category: v.category,
      visibility: "customer",
      order_id: v.orderId,
      owner_profile_id: auth.session.userId,
    },
    fileName: v.file.fileName,
    size: v.file.size,
  });
}

const portalFinalizeSchema = z.object({
  documentId: z.uuid(),
  path: z.string().max(400),
  fileName: z.string().min(1).max(255),
});

export async function finalizePortalUploadAction(
  input: unknown,
): Promise<ActionResult<{ versionId: string; version: number }>> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = portalFinalizeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const res = await finalizeUpload(auth.supabase, auth.session, "portal", parsed.data);
  if (res.ok) revalidatePath("/portal/orders");
  return res;
}
