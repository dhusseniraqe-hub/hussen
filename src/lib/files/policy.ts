/** Upload policy shared by client pre-checks and server verification (mirrors the DB CHECK + bucket config). */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const ALLOWED_FILE_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
} as const;

export type AllowedExt = keyof typeof ALLOWED_FILE_TYPES;
export const ACCEPT_ATTR = Object.keys(ALLOWED_FILE_TYPES)
  .map((e) => `.${e}`)
  .join(",");

export function extensionOf(fileName: string): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(fileName.trim());
  return m ? m[1]!.toLowerCase() : "";
}

export function expectedMime(fileName: string): string | null {
  const ext = extensionOf(fileName);
  return ext in ALLOWED_FILE_TYPES ? ALLOWED_FILE_TYPES[ext as AllowedExt] : null;
}

/** Keep only safe characters for display/download names (path separators and control chars removed). */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "file").slice(-200);
}
