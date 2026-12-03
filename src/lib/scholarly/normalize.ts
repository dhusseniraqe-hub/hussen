import type { Author, ScholarlyWork, WorkType } from "./types";

/** Normalise a DOI to lowercase "10.x/y" or null. */
export function normalizeDoi(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw
    .trim()
    .replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "")
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}

export function normTitle(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function workKey(doi: string | null, title: string, year: number | null): string {
  return doi ? `doi:${doi}` : `t:${normTitle(title)}|${year ?? ""}`;
}

/** Strip JATS/HTML markup that some providers put in titles and abstracts. Output is plain text. */
export function plainText(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s
    .replace(/<(jats:)?title>[^<]*<\/(jats:)?title>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return t || null;
}

/** Split "Given Family" display names into CSL parts (best effort; keeps literal for organisations). */
export function splitName(name: string): Author {
  const n = name.trim();
  if (!n) return { literal: "" };
  if (n.includes(",")) {
    const [family, given] = n.split(",", 2).map((s) => s.trim());
    return { family, given };
  }
  const parts = n.split(/\s+/);
  if (parts.length === 1) return { literal: n };
  return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") };
}

export function emptyWork(partial: Partial<ScholarlyWork> & { title: string }): ScholarlyWork {
  const doi = partial.doi ?? null;
  const year = partial.year ?? null;
  return {
    key: workKey(doi, partial.title, year),
    authors: [],
    year,
    venue: null,
    publisher: null,
    volume: null,
    issue: null,
    pages: null,
    doi,
    abstract: null,
    type: "other" as WorkType,
    citationCount: null,
    url: doi ? `https://doi.org/${doi}` : null,
    oaUrl: null,
    isOpenAccess: null,
    language: null,
    sources: [],
    externalIds: {},
    ...partial,
  };
}
