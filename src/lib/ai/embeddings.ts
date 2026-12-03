import "server-only";

/*
 * Embeddings adapter (Voyage AI, 1024-dim to match document_chunks.embedding).
 * Optional: without VOYAGE_API_KEY retrieval uses PostgreSQL full-text ranking
 * (match_document_chunks handles both). Text is sent only for documents whose
 * owner consented to external AI processing.
 */
export const EMBEDDING_DIMS = 1024;
const MODEL = process.env.EMBEDDINGS_MODEL || "voyage-3.5";

export type Embedder = {
  model: string;
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
};

export function getEmbedder(): Embedder | null {
  const key = process.env.VOYAGE_API_KEY;
  if ((process.env.EMBEDDINGS_PROVIDER ?? "voyage") !== "voyage" || !key) return null;
  return {
    model: MODEL,
    async embed(texts, kind) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 64) {
        const res = await fetch("https://api.voyageai.com/v1/embeddings", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: MODEL,
            input: texts.slice(i, i + 64),
            input_type: kind,
            output_dimension: EMBEDDING_DIMS,
          }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`embeddings_http_${res.status}`);
        const json = (await res.json()) as { data: { embedding: number[]; index: number }[] };
        const batch = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
        if (batch.some((v) => v.length !== EMBEDDING_DIMS)) throw new Error("embeddings_dims");
        out.push(...batch);
      }
      return out;
    },
  };
}

/** pgvector text literal. */
export const toVectorLiteral = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(",")}]`;
