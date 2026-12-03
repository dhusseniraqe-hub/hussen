import "server-only";
import type { PageText } from "./chunk";

export const AI_EXTRACTABLE_MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export class ExtractionError extends Error {
  constructor(readonly code: "unsupported" | "no_text" | "corrupt") {
    super(code);
  }
}

/**
 * Local text extraction — runs on our server, nothing leaves the platform here.
 * PDF: per page (page numbers preserved). DOCX: one logical section (no pages in the format).
 * Scanned PDFs without a text layer yield "no_text" (OCR is out of scope).
 */
export async function extractText(bytes: Uint8Array, mime: string): Promise<PageText[]> {
  let pages: PageText[];
  try {
    if (mime === AI_EXTRACTABLE_MIME.pdf) {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await pdfText(pdf, { mergePages: false });
      pages = text.map((t, i) => ({ page: i + 1, text: t }));
    } else if (mime === AI_EXTRACTABLE_MIME.docx) {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      pages = [{ page: null, text: value }];
    } else {
      throw new ExtractionError("unsupported");
    }
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError("corrupt");
  }
  const total = pages.reduce((n, p) => n + p.text.trim().length, 0);
  if (total < 40) throw new ExtractionError("no_text");
  return pages;
}
