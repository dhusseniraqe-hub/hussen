"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { fieldErrors } from "@/lib/validation/auth";
import { suggestDetails } from "@/lib/ready-research/ai-suggest";
import { DocxReadError, readDocxMeta } from "@/lib/ready-research/docx-meta";
import { readOfficeWordFile } from "@/lib/ready-research/server-ops";
import { READY_RESEARCH_MIME, readyResearchSchema, type ReadyResearchOutput } from "@/lib/validation/ready-research";
import type { Json } from "@/types/database";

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
  if (published) {
    const { data: row } = await auth.supabase
      .from("ready_research")
      .select("document_id, summary, price")
      .eq("id", id)
      .maybeSingle();
    if (!row) return fail("notFound");
    if (!row.document_id) return fail("fileRequired");
    if (!row.summary || !row.price) return fail("publishIncomplete");
  }
  const { error } = await auth.supabase.from("ready_research").update({ is_published: published }).eq("id", id);
  if (error) return error.code === "23514" ? fail("publishIncomplete") : dbFail(error);
  revalidate(id);
  return ok();
}

// ------------------------------------------------------------------ import from Word files
type Source = "document" | "file_name" | "ai";
type Autofill = { sources?: Record<string, Source>; ai?: { model: string; test_mode: boolean; at: string } };

const importSchema = z.object({
  documentId: uuid,
  price: z
    .union([z.string(), z.number(), z.null()])
    .transform((v) => (v === null || v === "" ? null : Number(String(v).replace(/[,\s]/g, ""))))
    .refine((v) => v === null || (Number.isFinite(v) && v > 0 && v <= 999_999_999), "number"),
});

function fileError(code: "notFound" | "wordOnly" | "scan" | "storage"): string {
  return code === "storage" ? "docxCorrupt" : code === "scan" ? "fileNotClean" : code;
}

function readError(err: unknown): string {
  return err instanceof DocxReadError ? (err.code === "no_text" ? "docxNoText" : "docxCorrupt") : "docxCorrupt";
}

/**
 * Create a DRAFT from an uploaded Word file: details are read locally from the file
 * (title, contents from headings, abstract section, pages, language). Nothing is sent
 * anywhere in this step; missing values stay empty for review.
 */
export async function importReadyResearchAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; title: string; missing: string[] }>> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = importSchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const limit = await rateLimit(`rr-import:${auth.session.userId}`, 120, 60 * 60 * 1000);
  if (!limit.allowed) return fail("rateLimited");

  const file = await readOfficeWordFile(auth.supabase, parsed.data.documentId);
  if (!file.ok) return fail(fileError(file.error));
  let meta;
  try {
    meta = await readDocxMeta(file.bytes);
  } catch (err) {
    return fail(readError(err));
  }

  const fallbackTitle = file.fileName
    .replace(/\.docx$/i, "")
    .replace(/[_]+/g, " ")
    .trim()
    .slice(0, 300);
  const title = meta.title ?? (fallbackTitle.length >= 3 ? fallbackTitle : `${fallbackTitle} — Word`);
  const sources: Record<string, Source> = { title: meta.title ? "document" : "file_name", language: "document" };
  if (meta.summary) sources.summary = "document";
  if (meta.tableOfContents) sources.tableOfContents = "document";
  if (meta.pages) sources.pages = "document";

  const { data, error } = await auth.supabase
    .from("ready_research")
    .insert({
      title,
      language: meta.language,
      pages: meta.pages,
      summary: meta.summary,
      table_of_contents: meta.tableOfContents,
      price: parsed.data.price,
      document_id: parsed.data.documentId,
      created_by: auth.session.userId,
      autofill: { sources } as Json,
    })
    .select("id")
    .single();
  if (error || !data) return dbFail(error);
  revalidate(data.id);
  const missing = [!meta.summary && "summary", !parsed.data.price && "price"].filter(Boolean) as string[];
  return ok({ id: data.id, title, missing });
}

/**
 * Ask the configured AI provider to suggest the field, level and (when the file has no
 * abstract) a summary. Sends the beginning of the office's own research text to the
 * provider. Fills only empty values (and a title taken from the file name); never
 * overwrites what staff wrote. The item stays a draft.
 */
export async function autofillReadyResearchAIAction(
  id: string,
): Promise<ActionResult<{ filled: string[]; testMode: boolean }>> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (!uuid.safeParse(id).success) return fail("invalid");
  const limit = await rateLimit(`rr-ai:${auth.session.userId}`, 120, 60 * 60 * 1000);
  if (!limit.allowed) return fail("rateLimited");

  const { data: item } = await auth.supabase
    .from("ready_research")
    .select("id, title, field, academic_level, summary, document_id, autofill")
    .eq("id", id)
    .maybeSingle();
  if (!item) return fail("notFound");
  if (!item.document_id) return fail("fileRequired");

  const file = await readOfficeWordFile(auth.supabase, item.document_id);
  if (!file.ok) return fail(fileError(file.error));
  let meta;
  try {
    meta = await readDocxMeta(file.bytes);
  } catch (err) {
    return fail(readError(err));
  }

  const res = await suggestDetails(auth.supabase, meta);
  if (!res.ok) return fail(res.error === "aiQuota" ? "aiOfficeQuota" : res.error);

  const autofill = (item.autofill ?? {}) as Autofill;
  const sources = { ...(autofill.sources ?? {}) };
  const patch: { title?: string; field?: string; academic_level?: never; summary?: string } = {};
  const filled: string[] = [];
  const s = res.suggestion;
  if (s) {
    if (s.title && sources.title === "file_name") {
      patch.title = s.title;
      sources.title = "ai";
      filled.push("title");
    }
    if (s.field && !item.field) {
      patch.field = s.field;
      sources.field = "ai";
      filled.push("field");
    }
    if (s.academicLevel && !item.academic_level) {
      patch.academic_level = s.academicLevel as never;
      sources.academicLevel = "ai";
      filled.push("academicLevel");
    }
    if (s.summary && !item.summary) {
      patch.summary = s.summary;
      sources.summary = "ai";
      filled.push("summary");
    }
  }
  const next: Autofill = {
    ...autofill,
    sources,
    ai: { model: res.model, test_mode: res.testMode, at: new Date().toISOString() },
  };
  const { error } = await auth.supabase
    .from("ready_research")
    .update({ ...patch, autofill: next as Json })
    .eq("id", id);
  if (error) return dbFail(error);
  revalidate(id);
  return ok({ filled, testMode: res.testMode });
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
