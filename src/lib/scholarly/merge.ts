import type { ProviderId, ScholarlyWork } from "./types";

const pick = <T>(a: T | null | undefined, b: T | null | undefined): T | null =>
  a !== null && a !== undefined && a !== "" ? a : (b ?? null);

/**
 * Bibliographic authority: publisher-deposited Crossref metadata first, then PubMed,
 * OpenAlex and Semantic Scholar. Used to decide which record's fields win in a merge.
 */
const AUTHORITY: ProviderId[] = ["crossref", "pubmed", "openalex", "semanticscholar"];
const rank = (w: ScholarlyWork) => Math.min(...w.sources.map((s) => AUTHORITY.indexOf(s)).filter((i) => i >= 0), 99);

/** Merge two records describing the same work; the more authoritative record's fields win when present. */
export function mergeWorks(x: ScholarlyWork, y: ScholarlyWork): ScholarlyWork {
  const [a, b] = rank(y) < rank(x) ? [y, x] : [x, y];
  return {
    ...a,
    key: x.key,
    authors: a.authors.length ? a.authors : b.authors,
    year: pick(a.year, b.year),
    venue: pick(a.venue, b.venue),
    publisher: pick(a.publisher, b.publisher),
    volume: pick(a.volume, b.volume),
    issue: pick(a.issue, b.issue),
    pages: pick(a.pages, b.pages),
    doi: pick(a.doi, b.doi),
    abstract: (a.abstract?.length ?? 0) >= (b.abstract?.length ?? 0) ? a.abstract : b.abstract,
    type: a.type !== "other" ? a.type : b.type,
    citationCount:
      a.citationCount === null
        ? b.citationCount
        : b.citationCount === null
          ? a.citationCount
          : Math.max(a.citationCount, b.citationCount),
    url: pick(a.url, b.url),
    oaUrl: pick(a.oaUrl, b.oaUrl),
    isOpenAccess: a.isOpenAccess === true || b.isOpenAccess === true ? true : pick(a.isOpenAccess, b.isOpenAccess),
    language: pick(a.language, b.language),
    sources: [...new Set([...a.sources, ...b.sources])] as ProviderId[],
    externalIds: { ...b.externalIds, ...a.externalIds },
  };
}

/**
 * Interleave provider result lists by rank (round-robin) and remove duplicates.
 * Works are matched by DOI first, then by normalised title + year.
 */
export function mergeResults(lists: ScholarlyWork[][]): ScholarlyWork[] {
  const byKey = new Map<string, ScholarlyWork>();
  const titleKey = new Map<string, string>(); // t:title|year -> canonical key
  const order: string[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const w = list[i];
      if (!w) continue;
      const tKey = w.key.startsWith("doi:") ? null : w.key;
      const altTitleKey = `t:${w.title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()}|${w.year ?? ""}`;
      const existingKey = byKey.has(w.key)
        ? w.key
        : (titleKey.get(altTitleKey) ?? (tKey && byKey.has(tKey) ? tKey : null));
      if (existingKey) {
        byKey.set(existingKey, mergeWorks(byKey.get(existingKey)!, w));
      } else {
        byKey.set(w.key, w);
        order.push(w.key);
        titleKey.set(altTitleKey, w.key);
      }
    }
  }
  return order.map((k) => byKey.get(k)!);
}
