import { getJson } from "../http";
import { emptyWork, normalizeDoi, plainText, splitName, workKey } from "../normalize";
import type { ProviderResult, ScholarlyWork, SearchQuery, WorkType } from "../types";

/*
 * Semantic Scholar Academic Graph API — https://api.semanticscholar.org/api-docs/graph
 * Works without a key but the shared pool is often rate-limited (HTTP 429); set
 * SEMANTIC_SCHOLAR_API_KEY for reliable access.
 */
const BASE = "https://api.semanticscholar.org/graph/v1";
const FIELDS = "title,authors,year,venue,externalIds,abstract,citationCount,openAccessPdf,url,publicationTypes,journal";

const TYPE_FILTER: Partial<Record<WorkType, string>> = {
  article: "JournalArticle",
  review: "Review",
  book: "Book",
  chapter: "BookSection",
  conference: "Conference",
  dataset: "Dataset",
};

function fromTypes(types: string[] | null | undefined): WorkType {
  const t = types ?? [];
  if (t.includes("Review")) return "review";
  if (t.includes("JournalArticle")) return "article";
  if (t.includes("Conference")) return "conference";
  if (t.includes("Book")) return "book";
  if (t.includes("BookSection")) return "chapter";
  if (t.includes("Dataset")) return "dataset";
  return "other";
}

const headers = () =>
  process.env.SEMANTIC_SCHOLAR_API_KEY ? { "x-api-key": process.env.SEMANTIC_SCHOLAR_API_KEY } : undefined;

export function semanticScholarUrl(q: SearchQuery): string {
  const params = new URLSearchParams({
    query: [q.q, q.subject].filter(Boolean).join(" "),
    offset: String((q.page - 1) * q.perPage),
    limit: String(q.perPage),
    fields: FIELDS,
  });
  if (q.yearFrom || q.yearTo) params.set("year", `${q.yearFrom ?? ""}-${q.yearTo ?? ""}`);
  if (q.openAccess) params.set("openAccessPdf", "");
  if (q.type && TYPE_FILTER[q.type]) params.set("publicationTypes", TYPE_FILTER[q.type]!);
  return `${BASE}/paper/search?${params}`;
}

type S2Paper = {
  paperId: string;
  title?: string | null;
  authors?: { name?: string }[];
  year?: number | null;
  venue?: string | null;
  externalIds?: { DOI?: string; PubMed?: string; PubMedCentral?: string } | null;
  abstract?: string | null;
  citationCount?: number | null;
  openAccessPdf?: { url?: string | null } | null;
  url?: string | null;
  publicationTypes?: string[] | null;
  journal?: { name?: string; volume?: string; pages?: string } | null;
};

export function parseS2Paper(p: S2Paper): ScholarlyWork | null {
  const title = plainText(p.title);
  if (!title) return null;
  const doi = normalizeDoi(p.externalIds?.DOI);
  const year = p.year ?? null;
  const oa = p.openAccessPdf?.url || null;
  return emptyWork({
    key: workKey(doi, title, year),
    title,
    doi,
    year,
    authors: (p.authors ?? []).map((a) => splitName(a.name ?? "")).filter((a) => a.family || a.literal),
    venue: p.journal?.name || p.venue || null,
    volume: p.journal?.volume?.trim() || null,
    pages: p.journal?.pages?.trim() || null,
    abstract: plainText(p.abstract),
    type: fromTypes(p.publicationTypes),
    citationCount: p.citationCount ?? null,
    url: p.url ?? (doi ? `https://doi.org/${doi}` : null),
    oaUrl: oa,
    isOpenAccess: oa ? true : null,
    sources: ["semanticscholar"],
    externalIds: {
      s2: p.paperId,
      ...(p.externalIds?.PubMed ? { pmid: p.externalIds.PubMed } : {}),
      ...(p.externalIds?.PubMedCentral ? { pmcid: `PMC${p.externalIds.PubMedCentral}` } : {}),
    },
  });
}

export function parseS2Search(json: { total?: number; data?: S2Paper[] }): ProviderResult {
  return {
    works: (json.data ?? []).map(parseS2Paper).filter((w): w is ScholarlyWork => w !== null),
    total: json.total ?? null,
  };
}

export async function searchSemanticScholar(q: SearchQuery): Promise<ProviderResult> {
  if (q.field === "doi") {
    const doi = normalizeDoi(q.q);
    if (!doi) return { works: [], total: 0 };
    const p = await getJson<S2Paper>(
      "semanticscholar",
      `${BASE}/paper/DOI:${encodeURIComponent(doi)}?fields=${FIELDS}`,
      { headers: headers() },
    );
    const w = parseS2Paper(p);
    return { works: w ? [w] : [], total: w ? 1 : 0 };
  }
  return parseS2Search(await getJson("semanticscholar", semanticScholarUrl(q), { headers: headers() }));
}
