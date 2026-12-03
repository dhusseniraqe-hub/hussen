import { getJson } from "../http";
import { emptyWork, normalizeDoi, plainText, workKey } from "../normalize";
import type { ProviderResult, ScholarlyWork, SearchQuery, WorkType } from "../types";

/* Crossref REST API — https://api.crossref.org/swagger-ui (free; mailto joins the polite pool). */
const BASE = "https://api.crossref.org";

const TYPE_FILTER: Partial<Record<WorkType, string>> = {
  article: "journal-article",
  book: "book",
  chapter: "book-chapter",
  thesis: "dissertation",
  conference: "proceedings-article",
  preprint: "posted-content",
  dataset: "dataset",
  report: "report",
};

function fromType(t: string | undefined): WorkType {
  switch (t) {
    case "journal-article":
      return "article";
    case "book":
    case "monograph":
    case "edited-book":
      return "book";
    case "book-chapter":
      return "chapter";
    case "dissertation":
      return "thesis";
    case "proceedings-article":
      return "conference";
    case "posted-content":
      return "preprint";
    case "dataset":
      return "dataset";
    case "report":
      return "report";
    default:
      return "other";
  }
}

export function crossrefUrl(q: SearchQuery): string {
  const params = new URLSearchParams({
    rows: String(q.perPage),
    offset: String((q.page - 1) * q.perPage),
    select:
      "DOI,title,author,issued,container-title,publisher,volume,issue,page,type,is-referenced-by-count,URL,abstract,license",
  });
  const text = [q.q, q.subject].filter(Boolean).join(" ");
  if (q.field === "author") {
    params.set("query.author", q.q);
    if (q.subject) params.set("query.bibliographic", q.subject);
  } else params.set("query.bibliographic", text);
  const filters: string[] = [];
  if (q.yearFrom) filters.push(`from-pub-date:${q.yearFrom}`);
  if (q.yearTo) filters.push(`until-pub-date:${q.yearTo}`);
  if (q.type && TYPE_FILTER[q.type]) filters.push(`type:${TYPE_FILTER[q.type]}`);
  if (filters.length) params.set("filter", filters.join(","));
  if (process.env.CROSSREF_MAILTO) params.set("mailto", process.env.CROSSREF_MAILTO);
  return `${BASE}/works?${params}`;
}

type CRItem = {
  DOI: string;
  title?: string[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { "date-parts"?: (number | null)[][] };
  "container-title"?: string[];
  publisher?: string;
  volume?: string;
  issue?: string;
  page?: string;
  type?: string;
  "is-referenced-by-count"?: number;
  URL?: string;
  abstract?: string;
  language?: string;
};

export function parseCrossrefItem(i: CRItem): ScholarlyWork | null {
  const title = plainText(i.title?.[0]);
  if (!title) return null;
  const doi = normalizeDoi(i.DOI);
  const year = i.issued?.["date-parts"]?.[0]?.[0] ?? null;
  return emptyWork({
    key: workKey(doi, title, year),
    title,
    doi,
    year,
    authors: (i.author ?? [])
      .map((a) => (a.family ? { family: a.family, given: a.given } : { literal: a.name ?? "" }))
      .filter((a) => a.family || a.literal),
    venue: i["container-title"]?.[0] ?? null,
    publisher: i.publisher ?? null,
    volume: i.volume ?? null,
    issue: i.issue ?? null,
    pages: i.page ?? null,
    abstract: plainText(i.abstract),
    type: fromType(i.type),
    citationCount: i["is-referenced-by-count"] ?? null,
    url: i.URL ?? (doi ? `https://doi.org/${doi}` : null),
    language: i.language ?? null,
    sources: ["crossref"],
  });
}

export function parseCrossrefSearch(json: {
  message?: { "total-results"?: number; items?: CRItem[] };
}): ProviderResult {
  return {
    works: (json.message?.items ?? []).map(parseCrossrefItem).filter((w): w is ScholarlyWork => w !== null),
    total: json.message?.["total-results"] ?? null,
  };
}

export async function searchCrossref(q: SearchQuery): Promise<ProviderResult> {
  if (q.field === "doi") {
    const doi = normalizeDoi(q.q);
    if (!doi) return { works: [], total: 0 };
    const json = await getJson<{ message: CRItem }>("crossref", `${BASE}/works/${encodeURIComponent(doi)}`);
    const w = parseCrossrefItem(json.message);
    return { works: w ? [w] : [], total: w ? 1 : 0 };
  }
  if (q.field === "title") {
    // Crossref has no title-only field query; bibliographic search then keep close title matches.
    const res = parseCrossrefSearch(await getJson("crossref", crossrefUrl(q)));
    const needle = q.q.toLowerCase();
    return { ...res, works: res.works.filter((w) => w.title.toLowerCase().includes(needle.slice(0, 40))) };
  }
  return parseCrossrefSearch(await getJson("crossref", crossrefUrl(q)));
}
