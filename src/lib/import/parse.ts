/**
 * Tabular file parsing for imports. CSV follows RFC 4180 (quoted fields, escaped
 * quotes, CRLF/LF), strips a UTF-8 BOM and auto-detects "," / ";" / tab delimiters.
 */
export type ParsedTable = { headers: string[]; rows: Record<string, string>[] };

export const IMPORT_LIMITS = { maxBytes: 2 * 1024 * 1024, maxRows: 2000 } as const;

export class ImportParseError extends Error {
  constructor(public code: "parse" | "tooLarge" | "tooMany" | "empty") {
    super(code);
  }
}

export function normalizeHeader(h: string): string {
  return h
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, "_");
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n/) === -1 ? undefined : src.search(/\r?\n/));
  const counts = { ",": 0, ";": 0, "\t": 0 } as Record<string, number>;
  let inQ = false;
  for (const ch of firstLine) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch]!++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]!;
  const delim = best[1] > 0 ? best[0] : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (quoted) throw new ImportParseError("parse");
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

async function parseXlsx(bytes: Uint8Array): Promise<string[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const cells: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) {
      const cell = r.getCell(c);
      const v = cell.value;
      cells.push(v instanceof Date ? v.toISOString().slice(0, 10) : (cell.text ?? "").toString());
    }
    out.push(cells);
  });
  return out.filter((r) => r.some((v) => v.trim() !== ""));
}

export async function parseTable(fileName: string, bytes: Uint8Array): Promise<ParsedTable> {
  if (bytes.length > IMPORT_LIMITS.maxBytes) throw new ImportParseError("tooLarge");
  let matrix: string[][];
  try {
    if (/\.xlsx$/i.test(fileName)) {
      if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new ImportParseError("parse");
      matrix = await parseXlsx(bytes);
    } else if (/\.csv$/i.test(fileName)) {
      matrix = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } else throw new ImportParseError("parse");
  } catch (e) {
    throw e instanceof ImportParseError ? e : new ImportParseError("parse");
  }
  if (matrix.length < 2) throw new ImportParseError("empty");
  if (matrix.length - 1 > IMPORT_LIMITS.maxRows) throw new ImportParseError("tooMany");
  const headers = matrix[0]!.map(normalizeHeader);
  const rows = matrix.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { headers, rows };
}
