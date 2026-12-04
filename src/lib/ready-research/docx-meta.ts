import "server-only";

/*
 * Local reading of a research Word file (.docx) — nothing leaves the platform here.
 * Every value comes from the file itself; anything not present stays null.
 *   title    : document properties (dc:title) → "Title" style → first heading
 *   contents : headings (levels 1–3), indented by level
 *   summary  : the section under a heading/paragraph named "الملخص"/"المستخلص"/"Abstract"/"پوختە"
 *   pages    : docProps/app.xml <Pages> (written by Word when saving)
 *   language : script detection (Kurdish Sorani letters → ku, Arabic → ar, else en)
 */

export type DocxBlock = { kind: "title" | "heading" | "p"; level: number; text: string };

export type DocxMeta = {
  title: string | null;
  summary: string | null;
  tableOfContents: string | null;
  pages: number | null;
  language: "ar" | "en" | "ku";
  /** Plain text in reading order (for the optional AI step). */
  text: string;
};

export class DocxReadError extends Error {
  constructor(readonly code: "corrupt" | "no_text") {
    super(code);
  }
}

const STYLE_MAP = [
  "p[style-name='Title'] => p.doc-title:fresh",
  "p[style-name='title'] => p.doc-title:fresh",
  "p.Title => p.doc-title:fresh",
  // Word's generated table-of-contents field repeats the headings; skip it.
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [`p[style-name='toc ${n}'] => !`, `p[style-name='TOC ${n}'] => !`]),
  "p[style-name='TOC Heading'] => !",
];

/** The label alone ("الملخص") or the label followed by a colon ("الملخص: …"). */
const SUMMARY_LABEL =
  /^(?:(?:ال)?(?:ملخص|مستخلص)(?:\s+(?:ال)?(?:بحث|دراسة|رسالة|أطروحة))?|abstract|summary|پوختە)\s*(?:[:：.-]|$)/i;
const KEYWORDS = /^(?:key\s?words|الكلمات المفتاحية|كلمات مفتاحية|کلیلە وشە)/i;
const GENERIC_TITLES = /^(document|untitled|مستند|microsoft word|new document|\s*)$/i;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}
const clean = (s: string) =>
  decode(s.replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

/** Mammoth HTML → ordered blocks (title, headings, paragraphs, list items). */
export function htmlToBlocks(html: string): DocxBlock[] {
  const blocks: DocxBlock[] = [];
  const re = /<(h[1-6]|p|li)((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g;
  for (const m of html.matchAll(re)) {
    const tag = m[1]!;
    const text = clean(m[3]!);
    if (!text) continue;
    if (tag === "p" && /class="doc-title"/.test(m[2] ?? "")) blocks.push({ kind: "title", level: 0, text });
    else if (tag.startsWith("h")) blocks.push({ kind: "heading", level: Number(tag[1]), text });
    else blocks.push({ kind: "p", level: 0, text });
  }
  return blocks;
}

export function detectLanguage(text: string): "ar" | "en" | "ku" {
  const sample = text.slice(0, 20000);
  const arabic = (sample.match(/[؀-ۿ]/g) ?? []).length;
  const latin = (sample.match(/[A-Za-z]/g) ?? []).length;
  if (arabic === 0 && latin === 0) return "ar";
  if (latin > arabic) return "en";
  // Sorani-specific letters (ڕ ڵ ۆ ێ ە) are rare in Arabic text.
  const kurdish = (sample.match(/[ڕڵۆێە]/g) ?? []).length;
  return kurdish / Math.max(arabic, 1) > 0.01 ? "ku" : "ar";
}

function findSummary(blocks: DocxBlock[]): string | null {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.kind === "title") continue;
    const label = b.text.match(SUMMARY_LABEL);
    if (!label) continue;
    const parts: string[] = [];
    const inline = b.text.slice(label[0].length).trim();
    if (inline) parts.push(inline);
    // A short inline text continues in the next paragraphs; a label on its own always does.
    if (inline.length < 100) {
      for (let j = i + 1; j < blocks.length; j++) {
        const n = blocks[j]!;
        if (n.kind !== "p" || SUMMARY_LABEL.test(n.text) || KEYWORDS.test(n.text)) break;
        parts.push(n.text);
        if (parts.join("\n").length >= 3800) break;
      }
    }
    const summary = parts.join("\n").trim().slice(0, 4000);
    if (summary.length >= 10) return summary;
  }
  return null;
}

export function metaFromBlocks(blocks: DocxBlock[], coreTitle: string | null, pages: number | null): DocxMeta {
  const text = blocks.map((b) => b.text).join("\n");
  const titleBlock = blocks.find((b) => b.kind === "title")?.text ?? null;
  const headings = blocks.filter((b) => b.kind === "heading");
  const firstHeading = headings[0]?.text ?? null;
  const candidates = [coreTitle, titleBlock, firstHeading]
    .map((s) => s?.trim() ?? "")
    .filter((s) => s.length >= 3 && s.length <= 300 && !GENERIC_TITLES.test(s));
  const title = candidates[0] ?? null;

  const tocLines = headings
    .filter((h) => h.level <= 3 && h.text !== title && h.text.length <= 200)
    .map((h) => `${"  ".repeat(h.level - 1)}${h.text}`);
  let toc: string | null = null;
  if (tocLines.length >= 2) {
    const lines: string[] = [];
    let size = 0;
    for (const l of tocLines) {
      if (size + l.length + 1 > 8000) break;
      lines.push(l);
      size += l.length + 1;
    }
    toc = lines.join("\n");
  }

  return {
    title,
    summary: findSummary(blocks),
    tableOfContents: toc,
    pages: pages && pages >= 1 && pages <= 2000 ? pages : null,
    language: detectLanguage(text),
    text,
  };
}

/** Read a .docx file's details. Throws DocxReadError on a broken file or one without text. */
export async function readDocxMeta(bytes: Uint8Array): Promise<DocxMeta> {
  let html: string;
  let coreTitle: string | null = null;
  let pages: number | null = null;
  try {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(bytes);
    const core = await zip.file("docProps/core.xml")?.async("string");
    const t = core?.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/)?.[1];
    coreTitle = t ? clean(t) || null : null;
    const app = await zip.file("docProps/app.xml")?.async("string");
    const p = app?.match(/<Pages>(\d+)<\/Pages>/)?.[1];
    pages = p ? Number(p) : null;

    const mammoth = await import("mammoth");
    const res = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) }, { styleMap: STYLE_MAP });
    html = res.value;
  } catch {
    throw new DocxReadError("corrupt");
  }
  const meta = metaFromBlocks(htmlToBlocks(html), coreTitle, pages);
  if (meta.text.replace(/\s/g, "").length < 40) throw new DocxReadError("no_text");
  return meta;
}
