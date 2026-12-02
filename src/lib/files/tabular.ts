/** Tabular export helpers (CSV/XLSX), shared by reports and import templates. */
export type Sheet = { name: string; columns: string[]; rows: (string | number | null)[][] };

/**
 * Neutralise spreadsheet formula injection (CWE-1236): a cell that starts with
 * = + - @ TAB or CR is prefixed with an apostrophe. Numbers are left untouched.
 */
export function safeCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvField(value: string | number | null | undefined): string {
  const v = String(safeCell(value));
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** UTF-8 with BOM so Excel opens Arabic text correctly. Multiple sheets become titled sections. */
export function toCsv(sheets: Sheet[]): string {
  const parts = sheets.map((s) =>
    [
      sheets.length > 1 ? csvField(`# ${s.name}`) : null,
      s.columns.map(csvField).join(","),
      ...s.rows.map((r) => r.map(csvField).join(",")),
    ]
      .filter((l) => l !== null)
      .join("\r\n"),
  );
  return "﻿" + parts.join("\r\n\r\n") + "\r\n";
}

export async function toXlsx(sheets: Sheet[], rtl: boolean): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "BAHITH";
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet", {
      views: [{ rightToLeft: rtl }],
    });
    ws.addRow(s.columns);
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows) ws.addRow(r.map(safeCell));
    ws.columns.forEach((c) => (c.width = 22));
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
