import { describe, expect, it } from "vitest";
import ar from "@/lib/i18n/dictionaries/ar";
import en from "@/lib/i18n/dictionaries/en";
import ku from "@/lib/i18n/dictionaries/ku";
import { resolveLocale, LOCALE_META } from "@/lib/i18n/config";
import { fmt, formatMoney, formatDate } from "@/lib/i18n/format";

function shape(obj: unknown, prefix = ""): string[] {
  if (Array.isArray(obj)) return [`${prefix}[${obj.length}]`, ...obj.flatMap((v, i) => shape(v, `${prefix}[${i}]`))];
  if (obj && typeof obj === "object")
    return Object.entries(obj).flatMap(([k, v]) => shape(v, prefix ? `${prefix}.${k}` : k));
  return [prefix];
}

function placeholders(obj: unknown, prefix = ""): Record<string, string> {
  if (typeof obj === "string") return { [prefix]: (obj.match(/\{\w+\}/g) ?? []).sort().join(",") };
  if (obj && typeof obj === "object")
    return Object.assign({}, ...Object.entries(obj).map(([k, v]) => placeholders(v, `${prefix}.${k}`)));
  return {};
}

describe("dictionaries", () => {
  it("English has exactly the same keys as Arabic", () => {
    expect(shape(en)).toEqual(shape(ar));
  });
  it("Kurdish scaffold has the same keys as Arabic", () => {
    expect(shape(ku)).toEqual(shape(ar));
  });
  it("placeholders match across locales", () => {
    expect(placeholders(en)).toEqual(placeholders(ar));
  });
  it("no empty strings", () => {
    const check = (o: unknown): boolean =>
      typeof o === "string"
        ? o.trim().length > 0
        : typeof o === "object" && o !== null
          ? Object.values(o).every(check)
          : true;
    expect(check(ar)).toBe(true);
    expect(check(en)).toBe(true);
  });
});

describe("locale resolution", () => {
  it("defaults to Arabic RTL and ignores unknown or disabled locales", () => {
    expect(resolveLocale(undefined)).toBe("ar");
    expect(resolveLocale("fr")).toBe("ar");
    expect(resolveLocale("ku")).toBe("ar"); // scaffolded but not enabled yet
    expect(resolveLocale("en")).toBe("en");
    expect(LOCALE_META.ar.dir).toBe("rtl");
    expect(LOCALE_META.en.dir).toBe("ltr");
  });
});

describe("formatting", () => {
  it("interpolates placeholders", () => {
    expect(fmt("Phase {n} of {m}", { n: 1, m: 7 })).toBe("Phase 1 of 7");
    expect(fmt("{missing}", {})).toBe("{missing}");
  });
  it("formats IQD without fractional digits", () => {
    const en = formatMoney(150000, "en");
    expect(en).toContain("150,000");
    expect(en).toMatch(/IQD/);
    expect(en).not.toMatch(/\.\d/);
    expect(formatMoney("1234.5", "en")).toContain("1,235");
  });
  it("formats dates in Asia/Baghdad", () => {
    // 2026-01-01T22:30Z is already Jan 2 in Baghdad (UTC+3)
    expect(formatDate("2026-01-01T22:30:00Z", "en")).toContain("2 Jan");
    expect(formatDate(null, "en")).toBe("—");
  });
});
