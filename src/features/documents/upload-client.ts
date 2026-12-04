"use client";

import { expectedMime } from "@/lib/files/policy";
import { createClient } from "@/lib/supabase/client";
import type { Enums } from "@/types/database";
import { finalizeUploadAction, prepareUploadAction } from "./actions";

export type UploadOutcome = { ok: true; documentId: string } | { ok: false; error: string };

/**
 * Upload one file as a new office document: prepare (server) → direct upload to
 * private storage → finalize (server sniffs the type and scans). Same pipeline as
 * the documents dialog; returns error codes of the documents/ops dictionaries.
 */
export async function uploadOfficeDocument(
  file: File,
  meta: { title: string; category: Enums<"document_category">; visibility: Enums<"document_visibility"> },
): Promise<UploadOutcome> {
  const prep = await prepareUploadAction({
    documentId: null,
    file: { fileName: file.name, size: file.size },
    meta: { ...meta, description: "", tags: "", orderId: "", customerId: "" },
  });
  if (!prep.ok || !prep.data) return { ok: false, error: prep.ok ? "generic" : prep.error };

  const { error: upErr } = await createClient()
    .storage.from("documents")
    .uploadToSignedUrl(prep.data.path, prep.data.token, file, { contentType: expectedMime(file.name) ?? undefined });
  if (upErr) return { ok: false, error: "storage" };

  const fin = await finalizeUploadAction({
    documentId: prep.data.documentId,
    path: prep.data.path,
    fileName: file.name,
    paymentId: null,
  });
  if (!fin.ok) return { ok: false, error: fin.error };
  return { ok: true, documentId: prep.data.documentId };
}
