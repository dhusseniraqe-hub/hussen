import { getJson } from "../http";
import { emptyWork, normalizeDoi, plainText, splitName, workKey } from "../normalize";
import type { ProviderResult, ScholarlyWork, SearchQuery, WorkType } from "../types";

/* OpenAlex — https://docs.openalex.org (free, no key; "mailto" joins the polite pool). */
const BASE = "https://api.openalex.org";

const TYPE_FILTER: Partial<Record<WorkType, string>> = {
  article: "article",
  review: "review",
  book: "book",
  chapter: "book-chapter",
  thesis: "dissertation",
  preprint: "preprint",
  dataset: "dataset",
  report: "report",
};

function fromType(t: string | null | undefined): WorkType {
  switch (t) {
    case "article":
      return "article";
    case "review":
      return "review";
    case "book":
      return "book";
    case "book-chapter":
      return "chapter";
    case "dissertation":
      return "thesis";
    case "preprint":
      return "preprint";
    case "dataset":
      return "dataset";
    case "report":
      return "report";
    default:
      return "other";
  }
}

/** OpenAlex ships abstracts as an inverted index; rebuild the original word order. */
export function rebuildAbstract(index: Record<string, number[]> | null | undefined): string | null {
  if (!index) return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  const text = words.filter(Boolean).join(" ").trim();
  return text || null;
}

const clean = (s: string) => s.replace(/[,|]/g, " ").trim();

export function openAlexUrl(q: SearchQuery): string {
  const filters: string[] = [];
  const text = [q.q, q.subject].filter(Boolean).join(" ");
  const params = new URLSearchParams({ per_page: String(q.perPage), page: String(q.page) });
  if (q.field === "title") filters.push(`title.search:${clean(q.q)}`);
  else if (q.field === "author") filters.push(`raw_author_name.search:${clean(q.q)}`);
  else params.set("search", text);
  if (q.field !== "all" && q.subject) params.set("search", q.subject);
  if (q.yearFrom || q.yearTo) filters.push(`publication_year:${q.yearFrom ?? ""}-${q.yearTo ?? ""}`);
  if (q.openAccess) filters.push("is_oa:true");
  if (q.type && TYPE_FILTER[q.type]) filters.push(`type:${TYPE_FILTER[q.type]}`);
  if (filters.length) params.set("filter", filters.join(","));
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  return `${BASE}/works?${params}`;
}

type OAWork = {
  id: string;
  doi?: string | null;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  type?: string | null;
  cited_by_count?: number | null;
  language?: string | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  authorships?: { author?: { display_name?: string } }[];
  primary_location?: {
    landing_page_url?: string | null;
    source?: { display_name?: string | null; host_organization_name?: string | null } | null;
  } | null;
  open_access?: { is_oa?: boolean; oa_url?: string | null } | null;
  best_oa_location?: { pdf_url?: string | null; landing_page_url?: string | null } | null;
  biblio?: {
    volume?: string | null;
    issue?: string | null;
    first_page?: string | null;
    last_page?: string | null;
  } | null;
  ids?: { pmid?: string | null; pmcid?: string | null } | null;
};

export function parseOpenAlexWork(w: OAWork): ScholarlyWork | null {
  const title = plainText(w.title ?? w.display_name);
  if (!title) return null;
  const doi = normalizeDoi(w.doi);
  const year = w.publication_year ?? null;
  const b = w.biblio ?? {};
  const pages = b.first_page
    ? b.last_page && b.last_page !== b.first_page
      ? `${b.first_page}-${b.last_page}`
      : b.first_page
    : null;
  return emptyWork({
    key: workKey(doi, title, year),
    title,
    doi,
    year,
    authors: (w.authorships ?? [])
      .map((a) => splitName(a.author?.display_name ?? ""))
      .filter((a) => a.family || a.literal),
    venue: w.primary_location?.source?.display_name ?? null,
    publisher: w.primary_location?.source?.host_organization_name ?? null,
    volume: b.volume ?? null,
    issue: b.issue ?? null,
    pages,
    abstract: rebuildAbstract(w.abstract_inverted_index),
    type: fromType(w.type),
    citationCount: w.cited_by_count ?? null,
    url: w.primary_location?.landing_page_url ?? (doi ? `https://doi.org/${doi}` : w.id),
    oaUrl: w.open_access?.oa_url ?? w.best_oa_location?.pdf_url ?? w.best_oa_location?.landing_page_url ?? null,
    isOpenAccess: w.open_access?.is_oa ?? null,
    language: w.language ?? null,
    sources: ["openalex"],
    externalIds: {
      openalex: w.id.replace("https://openalex.org/", ""),
      ...(w.ids?.pmid ? { pmid: w.ids.pmid.replace(/\D/g, "") } : {}),
      ...(w.ids?.pmcid ? { pmcid: w.ids.pmcid.split("/").pop()! } : {}),
    },
  });
}

export function parseOpenAlexSearch(json: { meta?: { count?: number }; results?: OAWork[] }): ProviderResult {
  return {
    works: (json.results ?? []).map(parseOpenAlexWork).filter((w): w is ScholarlyWork => w !== null),
    total: json.meta?.count ?? null,
  };
}

export async function searchOpenAlex(q: SearchQuery): Promise<ProviderResult> {
  if (q.field === "doi") {
    const doi = normalizeDoi(q.q);
    if (!doi) return { works: [], total: 0 };
    const w = await getJson<OAWork>("openalex", `${BASE}/works/https://doi.org/${encodeURIComponent(doi)}`);
    const parsed = parseOpenAlexWork(w);
    return { works: parsed ? [parsed] : [], total: parsed ? 1 : 0 };
  }
  return parseOpenAlexSearch(await getJson("openalex", openAlexUrl(q)));
}
