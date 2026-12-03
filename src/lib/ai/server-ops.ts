import "server-only";
import type { SessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { chunkPages } from "./chunk";
import { getEmbedder, toVectorLiteral } from "./embeddings";
import { AI_EXTRACTABLE_MIME, ExtractionError, extractText } from "./extract";
import { costUsd } from "./pricing";
import type { AIResponse } from "./types";

/*
 * Privileged AI operations (service role). Callers MUST authorize first; every
 * function re-proves visibility with the user's RLS-scoped client before acting.
 */
type Supa = Awaited<ReturnType<typeof createClient>>;

// ------------------------------------------------------------------ usage ledger
export async function finishUsage(
  usageId: number,
  outcome: { ok: true; response: AIResponse } | { ok: false; errorCode: string; model: string },
) {
  const admin = createAdminClient();
  const r = outcome.ok ? outcome.response : null;
  const { error } = await admin.rpc("ai_finish", {
    p_id: usageId,
    p_status: outcome.ok ? "ok" : "error",
    p_model: r?.model ?? (outcome.ok ? "" : outcome.model),
    p_input_tokens: r?.usage.inputTokens ?? 0,
    p_output_tokens: r?.usage.outputTokens ?? 0,
    p_cache_read_tokens: r?.usage.cacheReadTokens ?? 0,
    p_cache_write_tokens: r?.usage.cacheWriteTokens ?? 0,
    p_cost_usd: r ? costUsd(r.model, r.usage) : 0,
    p_request_id: r?.requestId ?? "",
    p_error_code: outcome.ok ? undefined : outcome.errorCode,
  });
  if (error) console.error("ai_finish failed", error.code);
}

// ------------------------------------------------------------------ ingestion
export type IngestResult = { ok: true; chunks: number; semantic: boolean } | { ok: false; error: string };

/**
 * Extract → chunk → (optional) embed → store chunks for one consented document.
 * Text extraction is local; only embeddings (if configured) leave the platform.
 */
export async function ingestDocument(
  supabase: Supa,
  session: SessionContext,
  documentId: string,
): Promise<IngestResult> {
  const { data: doc } = await supabase
    .from("documents")
    .select("id, office_id, owner_profile_id, ai_processing_consent, current_version, archived_at")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.owner_profile_id !== session.userId || doc.archived_at) return { ok: false, error: "forbidden" };
  if (!doc.ai_processing_consent) return { ok: false, error: "consent" };

  const { data: version } = await supabase
    .from("document_versions")
    .select("id, storage_path, mime_type, scan_status")
    .eq("document_id", doc.id)
    .eq("version", doc.current_version)
    .maybeSingle();
  if (!version) return { ok: false, error: "forbidden" };
  if (!Object.values<string>(AI_EXTRACTABLE_MIME).includes(version.mime_type))
    return { ok: false, error: "unsupported" };
  if (version.scan_status !== "clean" && version.scan_status !== "skipped") return { ok: false, error: "scan" };

  const admin = createAdminClient();
  const setState = (ai_status: "processing" | "ready" | "failed", ai_error: string | null = null) =>
    admin
      .from("documents")
      .update({ ai_status, ai_error, ai_processed_at: ai_status === "ready" ? new Date().toISOString() : null })
      .eq("id", doc.id);
  await setState("processing");

  try {
    const { data: blob, error: dlError } = await admin.storage.from("documents").download(version.storage_path);
    if (dlError || !blob) throw new ExtractionError("corrupt");
    const pages = await extractText(new Uint8Array(await blob.arrayBuffer()), version.mime_type);
    const chunks = chunkPages(pages);
    if (chunks.length === 0) throw new ExtractionError("no_text");

    let vectors: number[][] | null = null;
    const embedder = getEmbedder();
    if (embedder) {
      try {
        vectors = await embedder.embed(
          chunks.map((c) => c.content),
          "document",
        );
      } catch (err) {
        console.error("embeddings failed; falling back to lexical retrieval", (err as Error).message);
        vectors = null;
      }
    }

    await admin.from("document_chunks").delete().eq("document_version_id", version.id);
    const rows = chunks.map((c, i) => ({
      office_id: doc.office_id,
      document_version_id: version.id,
      chunk_index: c.index,
      page_number: c.page,
      content: c.content,
      token_count: c.tokenEstimate,
      embedding: vectors ? toVectorLiteral(vectors[i]!) : null,
      embedding_model: vectors ? embedder!.model : null,
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin.from("document_chunks").insert(rows.slice(i, i + 200));
      if (error) throw new Error("chunk_insert_failed");
    }
    await setState("ready");
    return { ok: true, chunks: rows.length, semantic: Boolean(vectors) };
  } catch (err) {
    const code = err instanceof ExtractionError ? err.code : "processing";
    await setState("failed", code);
    return { ok: false, error: code };
  }
}

/** Embed a query for semantic retrieval (null → lexical). Only for consented documents. */
export async function embedQuery(text: string): Promise<string | null> {
  const embedder = getEmbedder();
  if (!embedder) return null;
  try {
    const [v] = await embedder.embed([text], "query");
    return v ? toVectorLiteral(v) : null;
  } catch {
    return null;
  }
}
