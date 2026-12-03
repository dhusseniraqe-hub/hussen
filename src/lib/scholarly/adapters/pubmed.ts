import { getJson } from "../http";
import { emptyWork, normalizeDoi, plainText, splitName, workKey } from "../normalize";
import type { ProviderResult, ScholarlyWork, SearchQuery } from "../types";

/* NCBI E-utilities (PubMed) — https://www.ncbi.nlm.nih.gov/books/NBK25501/ */
const BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

const key = () => (process.env.NCBI_API_KEY ? `&api_key=${encodeURIComponent(process.env.NCBI_API_KEY)}` : "");

/** Build an Entrez query with field tags. Quotes are stripped to keep the term well-formed. */
export function pubmedTerm(q: SearchQuery): string {
  const v = q.q.replace(/["[\]]/g, " ").trim();
  const parts: string[] = [];
  if (q.field === "title") parts.push(`${v}[ti]`);
  else if (q.field === "author") parts.push(`${v}[au]`);
  else if (q.field === "doi") parts.push(`"${normalizeDoi(v) ?? v}"[doi]`);
  else parts.push(v);
  if (q.subject) parts.push(q.subject.replace(/["[\]]/g, " "));
  if (q.type === "review") parts.push("review[pt]");
  if (q.openAccess) parts.push("free full text[sb]");
  return parts.join(" AND ");
}

export function pubmedSearchUrl(q: SearchQuery): string {
  const params = new URLSearchParams({
    db: "pubmed",
    term: pubmedTerm(q),
    retmode: "json",
    retmax: String(q.perPage),
    retstart: String((q.page - 1) * q.perPage),
    sort: "relevance",
  });
  if (q.yearFrom || q.yearTo) {
    params.set("datetype", "pdat");
    params.set("mindate", String(q.yearFrom ?? 1800));
    params.set("maxdate", String(q.yearTo ?? 3000));
  }
  return `${BASE}/esearch.fcgi?${params}${key()}`;
}

type Summary = {
  uid: string;
  title?: string;
  pubdate?: string;
  fulljournalname?: string;
  source?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  pubtype?: string[];
  lang?: string[];
  authors?: { name: string; authtype?: string }[];
  articleids?: { idtype: string; value: string }[];
};

export function parsePubmedSummary(s: Summary): ScholarlyWork | null {
  const title = plainText(s.title)?.replace(/\.$/, "") ?? null;
  if (!title) return null;
  const ids = Object.fromEntries((s.articleids ?? []).map((a) => [a.idtype, a.value]));
  const doi = normalizeDoi(ids.doi);
  const year = Number(/\d{4}/.exec(s.pubdate ?? "")?.[0]) || null;
  const pmcid = ids.pmc || null;
  return emptyWork({
    key: workKey(doi, title, year),
    title,
    doi,
    year,
    // PubMed names are "Family Initials"; organisations are CollectiveName.
    authors: (s.authors ?? []).map((a) =>
      a.authtype === "CollectiveName"
        ? { literal: a.name }
        : (() => {
            const [family, ...rest] = a.name.split(" ");
            return rest.length ? { family, given: rest.join(" ") } : splitName(a.name);
          })(),
    ),
    venue: s.fulljournalname || s.source || null,
    volume: s.volume || null,
    issue: s.issue || null,
    pages: s.pages || null,
    type: (s.pubtype ?? []).some((t) => /review/i.test(t)) ? "review" : "article",
    url: `https://pubmed.ncbi.nlm.nih.gov/${s.uid}/`,
    oaUrl: pmcid ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcid}/` : null,
    isOpenAccess: pmcid ? true : null,
    language: s.lang?.[0] ?? null,
    sources: ["pubmed"],
    externalIds: { pmid: s.uid, ...(pmcid ? { pmcid } : {}) },
  });
}

export function parsePubmedSummaries(json: {
  result?: Record<string, unknown> & { uids?: string[] };
}): ScholarlyWork[] {
  const r = json.result;
  if (!r?.uids) return [];
  return r.uids.map((id) => parsePubmedSummary(r[id] as Summary)).filter((w): w is ScholarlyWork => w !== null);
}

export async function searchPubmed(q: SearchQuery): Promise<ProviderResult> {
  const es = await getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pubmed", pubmedSearchUrl(q));
  const ids = es.esearchresult?.idlist ?? [];
  const total = Number(es.esearchresult?.count ?? 0);
  if (!ids.length) return { works: [], total };
  const sum = await getJson<{ result?: Record<string, unknown> & { uids?: string[] } }>(
    "pubmed",
    `${BASE}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}${key()}`,
  );
  return { works: parsePubmedSummaries(sum), total };
}
