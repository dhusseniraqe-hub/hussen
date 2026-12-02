import { ALLOWED_FILE_TYPES, extensionOf, type AllowedExt } from "./policy";

export type SniffResult = { ok: true; mime: string } | { ok: false; reason: "type" | "mismatch" | "macro" };

const startsWith = (buf: Uint8Array, sig: number[], offset = 0) => sig.every((b, i) => buf[offset + i] === b);

function containsAscii(buf: Uint8Array, needle: string): boolean {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = 0; i <= buf.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (buf[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * Verify that the bytes really are the type the extension claims.
 * OOXML files are ZIPs: the part names (stored uncompressed in ZIP headers) identify
 * Word/Excel/PowerPoint and reveal VBA macro projects, which are rejected.
 */
export function sniffFile(fileName: string, bytes: Uint8Array): SniffResult {
  const ext = extensionOf(fileName);
  if (!(ext in ALLOWED_FILE_TYPES)) return { ok: false, reason: "type" };
  const mime = ALLOWED_FILE_TYPES[ext as AllowedExt];
  const head = bytes.subarray(0, 16);

  switch (ext as AllowedExt) {
    case "pdf":
      return startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d]) ? { ok: true, mime } : { ok: false, reason: "mismatch" };
    case "png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? { ok: true, mime }
        : { ok: false, reason: "mismatch" };
    case "jpg":
    case "jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]) ? { ok: true, mime } : { ok: false, reason: "mismatch" };
    case "webp":
      return startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)
        ? { ok: true, mime }
        : { ok: false, reason: "mismatch" };
    case "docx":
    case "xlsx":
    case "pptx": {
      if (!startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return { ok: false, reason: "mismatch" };
      const marker = { docx: "word/", xlsx: "xl/", pptx: "ppt/" }[ext as "docx" | "xlsx" | "pptx"];
      if (!containsAscii(bytes, "[Content_Types].xml") || !containsAscii(bytes, marker))
        return { ok: false, reason: "mismatch" };
      if (containsAscii(bytes, "vbaProject.bin")) return { ok: false, reason: "macro" };
      return { ok: true, mime };
    }
    case "csv": {
      // Text only: no NUL bytes and valid UTF-8 in the first 64 KB.
      const sample = bytes.subarray(0, 65536);
      if (sample.includes(0)) return { ok: false, reason: "mismatch" };
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(
          sample.length === bytes.length ? sample : trimPartialUtf8(sample),
        );
      } catch {
        return { ok: false, reason: "mismatch" };
      }
      return { ok: true, mime };
    }
  }
}

/** Drop a trailing, cut-off UTF-8 sequence from a sample. */
function trimPartialUtf8(buf: Uint8Array): Uint8Array {
  const end = buf.length;
  for (let i = 1; i <= 3 && end - i >= 0; i++) {
    const b = buf[end - i]!;
    if ((b & 0xc0) === 0xc0) return buf.subarray(0, end - i); // start byte of an incomplete sequence
    if ((b & 0xc0) !== 0x80) break;
  }
  return buf.subarray(0, end);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
