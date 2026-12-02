import { createServer, type AddressInfo } from "node:net";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { expectedMime, sanitizeFileName } from "@/lib/files/policy";
import { sha256Hex, sniffFile } from "@/lib/files/sniff";
import { safeCell, toCsv, toXlsx } from "@/lib/files/tabular";
import {
  ENTITY_DEFS,
  evaluateRows,
  normalizeDoi,
  parseAuthors,
  resolveHeaders,
  type LookupContext,
} from "@/lib/import/entities";
import { parseCsv, parseTable } from "@/lib/import/parse";
import { monthGrid, shiftMonth } from "@/lib/i18n/month";
import { scanWithClamd } from "@/lib/integrations/malware/clamav";
import { verifyHmacSignature } from "@/lib/integrations/payments";
import { reportRange } from "@/lib/validation/finance";

const enc = (s: string) => new TextEncoder().encode(s);

describe("file sniffing", () => {
  it("accepts real signatures and rejects mismatches", () => {
    expect(sniffFile("a.pdf", enc("%PDF-1.7 ...")).ok).toBe(true);
    expect(sniffFile("a.pdf", enc("<html>")).ok).toBe(false);
    expect(sniffFile("a.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])).ok).toBe(true);
    expect(sniffFile("a.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])).ok).toBe(true);
    expect(sniffFile("evil.exe", enc("MZ")).ok).toBe(false);
  });
  it("identifies OOXML parts and rejects macros", () => {
    const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc("[Content_Types].xml word/document.xml")]);
    expect(sniffFile("x.docx", docx)).toEqual({ ok: true, mime: expectedMime("x.docx") });
    expect(sniffFile("x.xlsx", docx).ok).toBe(false); // a Word file renamed .xlsx
    const macro = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc("[Content_Types].xml word/vbaProject.bin")]);
    expect(sniffFile("x.docx", macro)).toEqual({ ok: false, reason: "macro" });
  });
  it("CSV must be UTF-8 text", () => {
    expect(sniffFile("a.csv", enc("الاسم,الهاتف\nعلي,0770")).ok).toBe(true);
    expect(sniffFile("a.csv", new Uint8Array([0x61, 0, 0x62])).ok).toBe(false);
  });
  it("sanitises file names and hashes content", async () => {
    expect(sanitizeFileName("../../etc/passwd")).not.toContain("/");
    expect(sanitizeFileName("رسالة ماجستير.pdf")).toBe("رسالة ماجستير.pdf");
    expect(await sha256Hex(enc("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("spreadsheet export safety", () => {
  it("neutralises formula injection in CSV and XLSX", async () => {
    expect(safeCell('=HYPERLINK("http://x")')).toBe('\'=HYPERLINK("http://x")');
    expect(safeCell("+964")).toBe("'+964");
    expect(safeCell(-5)).toBe(-5);
    const csv = toCsv([{ name: "s", columns: ["a"], rows: [["=1+1"], ['he said "hi", ok']] }]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"he said ""hi"", ok"');
    const xlsx = await toXlsx([{ name: "تقرير", columns: ["x"], rows: [["=cmd"]] }], true);
    expect(xlsx[0]).toBe(0x50);
  });
});

describe("import parsing", () => {
  it("parses CSV with quotes, BOM, CRLF and semicolons", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
    ]);
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
  it("reads xlsx and rejects bad input", async () => {
    const xlsx = await toXlsx([{ name: "c", columns: ["Full Name", "Phone"], rows: [["علي", "07701234567"]] }], false);
    const t = await parseTable("c.xlsx", xlsx);
    expect(t.headers).toEqual(["full_name", "phone"]);
    expect(t.rows[0]).toEqual({ full_name: "علي", phone: "07701234567" });
    await expect(parseTable("c.xlsx", enc("not a zip"))).rejects.toThrow();
    await expect(parseTable("c.txt", enc("a\n1"))).rejects.toThrow();
    await expect(parseTable("c.csv", enc("only,headers"))).rejects.toThrow("empty");
  });
});

const ctx = (over: Partial<LookupContext> = {}): LookupContext => ({
  today: "2026-12-02",
  universities: new Map([["جامعه بغداد", "11111111-1111-4111-8111-111111111111"]]),
  services: new Map([["proofreading", "22222222-2222-4222-8222-222222222222"]]),
  customers: new Map([["CUS-2026-000001", "33333333-3333-4333-8333-333333333333"]]),
  existingKeys: new Set(),
  ...over,
});

describe("import entities", () => {
  it("maps Arabic headers, validates, and flags duplicates in file and DB", () => {
    const def = ENTITY_DEFS.customers;
    const headers = ["الاسم", "الهاتف", "الجامعة", "المرحلة", "unknown_col"];
    const { mapping, unknown, missing } = resolveHeaders(headers, def.columns);
    expect(unknown).toEqual(["unknown_col"]);
    expect(missing).toEqual([]);
    const rows = [
      { الاسم: "زينب علي", الهاتف: "0770 123 4567", الجامعة: "جامعة بغداد", المرحلة: "ماجستير" },
      { الاسم: "زينب علي", الهاتف: "07701234567", الجامعة: "", المرحلة: "" }, // same phone → dup in file
      { الاسم: "أ", الهاتف: "", الجامعة: "", المرحلة: "" }, // too short
      { الاسم: "حسن كريم", الهاتف: "07809998888", الجامعة: "", المرحلة: "bachelor" }, // exists in DB
      { الاسم: "سارة", الهاتف: "", الجامعة: "جامعة غير موجودة", المرحلة: "" },
    ];
    const { preview, valid } = evaluateRows(
      def,
      rows,
      mapping,
      headers,
      ctx({ existingKeys: new Set(["tel:7809998888"]) }),
    );
    expect(preview.map((p) => p.state)).toEqual(["valid", "duplicate", "invalid", "duplicate", "invalid"]);
    expect(preview[1]!.issues).toEqual(["dupInFile"]);
    expect(preview[3]!.issues).toEqual(["dupInDb"]);
    expect(preview[4]!.issues).toContain("university:required");
    expect(valid[0]).toMatchObject({
      full_name: "زينب علي",
      university_id: "11111111-1111-4111-8111-111111111111",
      academic_level: "master",
      source: "import",
    });
  });

  it("orders resolve customers by number and require them", () => {
    const def = ENTITY_DEFS.orders;
    const headers = ["customer", "title", "service", "price", "deposit"];
    const { mapping } = resolveHeaders(headers, def.columns);
    const { preview, valid } = evaluateRows(
      def,
      [
        { customer: "cus-2026-000001", title: "Chapter 1", service: "proofreading", price: "100000", deposit: "50000" },
        { customer: "CUS-9999", title: "Ghost", service: "", price: "1", deposit: "0" },
        { customer: "CUS-2026-000001", title: "Too much deposit", service: "", price: "100", deposit: "500" },
      ],
      mapping,
      headers,
      ctx(),
    );
    expect(preview.map((p) => p.state)).toEqual(["valid", "invalid", "invalid"]);
    expect(preview[1]!.issues).toContain("customer:customerNotFound");
    expect(valid[0]).toMatchObject({
      customer_id: "33333333-3333-4333-8333-333333333333",
      service_id: "22222222-2222-4222-8222-222222222222",
      price: 100000,
      order_date: "2026-12-02",
    });
  });

  it("sources normalise DOIs and authors", () => {
    expect(normalizeDoi("https://doi.org/10.1000/XYZ.123")).toBe("10.1000/xyz.123");
    expect(normalizeDoi("not-a-doi")).toBeNull();
    expect(parseAuthors("Smith, John; Ali Hassan")).toEqual([
      { family: "Smith", given: "John" },
      { family: "Hassan", given: "Ali" },
    ]);
    const def = ENTITY_DEFS.sources;
    const headers = ["title", "doi", "year"];
    const { mapping } = resolveHeaders(headers, def.columns);
    const { preview } = evaluateRows(
      def,
      [
        { title: "Deep learning for Arabic NLP", doi: "10.1000/abc", year: "2021" },
        { title: "Same DOI other title", doi: "doi:10.1000/ABC", year: "2021" },
        { title: "Bad year", doi: "", year: "21" },
      ],
      mapping,
      headers,
      ctx(),
    );
    expect(preview.map((p) => p.state)).toEqual(["valid", "duplicate", "invalid"]);
  });
});

describe("calendar & report helpers", () => {
  it("builds a 6-week Sunday-first grid", () => {
    const g = monthGrid(2026, 12);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-29"); // 1 Dec 2026 is a Tuesday
    expect(g).toContain("2026-12-31");
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
  it("report ranges default to month-to-date and are ordered", () => {
    expect(reportRange({}, "2026-12-15")).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(reportRange({ from: "2026-12-10", to: "2026-12-01" }, "2026-12-15")).toEqual({
      from: "2026-12-01",
      to: "2026-12-10",
    });
    expect(reportRange({ from: "garbage" }, "2026-12-15").from).toBe("2026-12-01");
  });
});

describe("integrations", () => {
  it("clamd INSTREAM client reports clean / infected / error", async () => {
    const server = createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        if (buf.length >= 14 && buf.subarray(buf.length - 4).equals(Buffer.alloc(4))) {
          sock.end(buf.includes(Buffer.from("EICAR")) ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    expect(await scanWithClamd("127.0.0.1", port, enc("hello world"))).toBe("clean");
    expect(await scanWithClamd("127.0.0.1", port, enc("X5O!P%@AP EICAR test"))).toBe("infected");
    server.close();
    expect(await scanWithClamd("127.0.0.1", 1, enc("x"), 1000)).toBe("error");
  });

  it("webhook HMAC verification is strict", () => {
    const body = '{"id":"evt_1"}';
    const sig = createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyHmacSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyHmacSignature(body, `sha256=${sig}`, "s3cret")).toBe(true);
    expect(verifyHmacSignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifyHmacSignature(body, null, "s3cret")).toBe(false);
    expect(verifyHmacSignature(body, sig, "")).toBe(false);
  });
});
