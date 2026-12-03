/*
 * Pure text → chunk splitting for retrieval. Chunks never cross page boundaries,
 * so every chunk keeps the page number it came from (citations show "p. N").
 */

export type PageText = { page: number | null; text: string };
export type Chunk = { index: number; page: number | null; content: string; tokenEstimate: number };

export const CHUNK_TARGET_CHARS = 1400;
export const CHUNK_OVERLAP_CHARS = 200;
export const MAX_CHUNKS = 1500;

export function normalizeExtracted(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/[\t\f\v\r]+/g, " ")
    .replace(/[  ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Rough token estimate (≈ 4 chars/token for Latin, ≈ 2.5 for Arabic script). */
export function estimateTokens(text: string): number {
  const arabic = (text.match(/[؀-ۿ]/g) ?? []).length;
  return Math.ceil(arabic / 2.5 + (text.length - arabic) / 4);
}

function splitLong(paragraph: string, size: number): string[] {
  if (paragraph.length <= size) return [paragraph];
  const sentences = paragraph.split(/(?<=[.!?؟。])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (s.length > size) {
      if (cur) {
        out.push(cur);
        cur = "";
      }
      for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
      continue;
    }
    if ((cur + " " + s).trim().length > size) {
      out.push(cur.trim());
      cur = s;
    } else cur = `${cur} ${s}`.trim();
  }
  if (cur) out.push(cur);
  return out;
}

export function chunkPages(pages: PageText[], size = CHUNK_TARGET_CHARS, overlap = CHUNK_OVERLAP_CHARS): Chunk[] {
  const chunks: Chunk[] = [];
  for (const { page, text } of pages) {
    const clean = normalizeExtracted(text);
    if (!clean) continue;
    const parts = clean
      .split(/\n\s*\n|\n(?=\S)/)
      .flatMap((p) => splitLong(p.trim(), size))
      .filter(Boolean);
    let cur = "";
    const flush = () => {
      if (!cur.trim()) return;
      const content = cur.trim();
      chunks.push({ index: chunks.length, page, content, tokenEstimate: estimateTokens(content) });
      cur = content.length > overlap ? content.slice(-overlap).replace(/^\S*\s/, "") : "";
    };
    for (const part of parts) {
      if (cur && cur.length + part.length + 1 > size) flush();
      // Drop the carried overlap if it would push this chunk past the target size.
      if (cur && cur.length + part.length + 1 > size) cur = "";
      cur = cur ? `${cur}\n${part}` : part;
    }
    // Do not carry overlap across pages: emit the remainder, then reset.
    if (cur.trim()) {
      const content = cur.trim();
      const last = chunks.at(-1);
      if (!(last && last.page === page && last.content.endsWith(content))) {
        chunks.push({ index: chunks.length, page, content, tokenEstimate: estimateTokens(content) });
      }
    }
    if (chunks.length >= MAX_CHUNKS) return chunks.slice(0, MAX_CHUNKS);
  }
  return chunks;
}
