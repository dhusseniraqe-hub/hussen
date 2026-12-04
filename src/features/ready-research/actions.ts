"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { fieldErrors } from "@/lib/validation/auth";
import { READY_RESEARCH_MIME, readyResearchSchema, type ReadyResearchOutput } from "@/lib/validation/ready-research";

const uuid = z.uuid();

function revalidate(id?: string) {
  revalidatePath("/admin/ready-research");
  if (id) revalidatePath(`/admin/ready-research/${id}`);
  revalidatePath("/ready-research");
  revalidatePath("/portal/ready-research");
}

function toRow(v: ReadyResearchOutput) {
  return {
    title: v.title,
    field: v.field,
    academic_level: v.academicLevel,
    language: v.language,
    pages: v.pages,
    summary: v.summary,
    table_of_contents: v.tableOfContents,
    price: v.price,
  };
}

// ------------------------------------------------------------------ admin
export async function saveReadyResearchAction(
  id: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !uuid.safeParse(id).success) return fail("invalid");
  const parsed = readyResearchSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const query = id
    ? auth.supabase.from("ready_research").update(toRow(parsed.data)).eq("id", id).select("id").single()
    : auth.supabase
        .from("ready_research")
        .insert({ ...toRow(parsed.data), created_by: auth.session.userId })
        .select("id")
        .single();
  const { data, error } = await query;
  if (error || !data) return dbFail(error);
  revalidate(data.id);
  return ok({ id: data.id });
}

/** Link an uploaded office document as the item's file. Only Word (.docx) files are sold. */
export async function attachReadyResearchFileAction(id: string, documentId: string): Promise<ActionResult> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (!uuid.safeParse(id).success || !uuid.safeParse(documentId).success) return fail("invalid");
  const { data: doc } = await auth.supabase
    .from("documents")
    .select("id, current_version")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc) return fail("notFound");
  const { data: current } = await auth.supabase
    .from("document_versions")
    .select("mime_type")
    .eq("document_id", doc.id)
    .eq("version", doc.current_version)
    .maybeSingle();
  if (!current) return fail("notFound");
  if (current.mime_type !== READY_RESEARCH_MIME) return fail("wordOnly");
  const { error } = await auth.supabase.from("ready_research").update({ document_id: documentId }).eq("id", id);
  if (error) return dbFail(error);
  revalidate(id);
  return ok();
}

export async function setReadyResearchPublishedAction(id: string, published: boolean): Promise<ActionResult> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (!uuid.safeParse(id).success) return fail("invalid");
  const { error } = await auth.supabase.from("ready_research").update({ is_published: published }).eq("id", id);
  if (error) return error.code === "23514" ? fail("fileRequired") : dbFail(error);
  revalidate(id);
  return ok();
}

// ------------------------------------------------------------------ portal
export async function buyReadyResearchAction(
  raw: unknown,
): Promise<ActionResult<{ kind: "owned" | "invoice"; invoiceId?: string }>> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.object({ id: uuid }).safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const limit = await rateLimit(
    `rr-buy:${auth.session.userId}`,
    RATE_LIMITS.mutation.limit,
    RATE_LIMITS.mutation.windowMs,
  );
  if (!limit.allowed) return fail("rateLimited");
  const { data, error } = await auth.supabase.rpc("portal_buy_ready_research", { p_id: parsed.data.id });
  if (error) return error.code === "P0002" ? fail("notFound") : dbFail(error);
  const r = data as { kind: "owned" | "invoice"; invoice_id?: string };
  revalidate();
  revalidatePath("/portal/invoices");
  return ok({ kind: r.kind, invoiceId: r.invoice_id });
}

const paySchema = z.object({
  invoiceId: uuid,
  method: z.enum(["bank_transfer", "zaincash", "qi_card", "vee_pay"]),
  reference: z.string().trim().max(120),
  documentId: uuid.nullable(),
  idempotencyKey: z.string().min(8).max(200),
});

/** Transfer receipt for the student's own purchase invoice; an accountant confirms it in Payments. */
export async function submitReadyResearchPaymentAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = paySchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const v = parsed.data;
  if (!v.reference && !v.documentId) return fail("validation");
  const { error } = await auth.supabase.rpc("portal_submit_ready_research_payment", {
    p_invoice_id: v.invoiceId,
    p_method: v.method,
    p_reference: v.reference,
    // null is sent as JSON null (the RPC accepts a receipt-less payment with a reference)
    p_document_id: v.documentId as string,
    p_idempotency_key: v.idempotencyKey,
  });
  if (error) {
    if (error.code === "23505") return fail("duplicate");
    if (error.code === "23514") return fail("paymentPending");
    return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  }
  revalidate();
  revalidatePath("/portal/invoices");
  return ok();
}
