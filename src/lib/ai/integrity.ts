import "server-only";
import { searchScholarly } from "@/lib/scholarly";
import { normalizeDoi, normTitle } from "@/lib/scholarly/normalize";
import type { ScholarlyWork } from "@/lib/scholarly/types";

/*
 * Post-generation integrity checks. The model is instructed never to invent
 * references; these checks enforce it by verifying every DOI it mentions.
 */

const DOI_RE = /\b10\.\d{4,9}\/[^\s"'<>()\]]+/gi;

export function extractDois(text: string): string[] {
  const found = (text.match(DOI_RE) ?? []).map((d) => normalizeDoi(d.replace(/[.,;:]+$/, ""))).filter(Boolean);
  return [...new Set(found as string[])];
}

export type DoiCheck = { doi: string; status: "source" | "verified" | "unverified" };

async function lookupDoi(doi: string): Promise<ScholarlyWork | null> {
  try {
    const res = await searchScholarly({
      q: doi,
      field: "doi",
      yearFrom: null,
      yearTo: null,
      type: null,
      openAccess: false,
      subject: null,
      page: 1,
      perPage: 1,
      providers: ["crossref", "openalex"],
    });
    return res.works.find((w) => w.doi === doi) ?? null;
  } catch {
    return null;
  }
}

/** DOIs mentioned in an answer: those from supplied sources pass; others are looked up (max 8). */
export async function checkAnswerDois(answer: string, sourceDois: string[]): Promise<DoiCheck[]> {
  const known = new Set(sourceDois.map((d) => normalizeDoi(d)).filter(Boolean));
  const dois = extractDois(answer).slice(0, 8);
  return Promise.all(
    dois.map(async (doi): Promise<DoiCheck> => {
      if (known.has(doi)) return { doi, status: "source" };
      return { doi, status: (await lookupDoi(doi)) ? "verified" : "unverified" };
    }),
  );
}

// ------------------------------------------------------------------ reference list checker
export type ReferenceCheck = {
  input: string;
  status: "verified" | "likely" | "not_found" | "doi_not_found";
  doi: string | null;
  match: { title: string; year: number | null; venue: string | null; doi: string | null } | null;
};

export function splitReferenceList(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(\[\d+\]|\d+[.)]|[-•*])\s*/, "").trim())
    .filter((l) => l.length >= 15)
    .slice(0, 25);
}

function tokens(s: string) {
  return new Set(
    normTitle(s)
      .split(" ")
      .filter((w) => w.length > 2),
  );
}

/** Share of the candidate title's words that appear in the pasted reference. */
export function titleCoverage(reference: string, title: string): number {
  const t = tokens(title);
  if (t.size === 0) return 0;
  const r = tokens(reference);
  let hit = 0;
  for (const w of t) if (r.has(w)) hit++;
  return hit / t.size;
}

const brief = (w: ScholarlyWork) => ({ title: w.title, year: w.year, venue: w.venue, doi: w.doi });

export async function checkReference(input: string): Promise<ReferenceCheck> {
  const doi = extractDois(input)[0] ?? null;
  if (doi) {
    const w = await lookupDoi(doi);
    if (!w) return { input, status: "doi_not_found", doi, match: null };
    return { input, status: titleCoverage(input, w.title) >= 0.6 ? "verified" : "likely", doi, match: brief(w) };
  }
  try {
    const res = await searchScholarly({
      q: input.slice(0, 300),
      field: "all",
      yearFrom: null,
      yearTo: null,
      type: null,
      openAccess: false,
      subject: null,
      page: 1,
      perPage: 3,
      providers: ["crossref"],
    });
    const best = res.works.map((w) => ({ w, cov: titleCoverage(input, w.title) })).sort((a, b) => b.cov - a.cov)[0];
    if (best && best.cov >= 0.85) return { input, status: "likely", doi: null, match: brief(best.w) };
  } catch {
    /* provider failure → not found (reported as such, never as verified) */
  }
  return { input, status: "not_found", doi: null, match: null };
}
