import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crossrefUrl, parseCrossrefItem, parseCrossrefSearch } from "@/lib/scholarly/adapters/crossref";
import { openAlexUrl, parseOpenAlexSearch, rebuildAbstract } from "@/lib/scholarly/adapters/openalex";
import { parsePubmedSummaries, pubmedSearchUrl, pubmedTerm } from "@/lib/scholarly/adapters/pubmed";
import { parseS2Paper, semanticScholarUrl } from "@/lib/scholarly/adapters/semanticscholar";
import { parseUnpaywall } from "@/lib/scholarly/adapters/unpaywall";
import { getJson, ProviderHttpError } from "@/lib/scholarly/http";
import { mergeResults } from "@/lib/scholarly/merge";
import { normalizeDoi, plainText, splitName } from "@/lib/scholarly/normalize";
import type { SearchQuery } from "@/lib/scholarly/types";

const fx = (name: string) => JSON.parse(readFileSync(resolve(__dirname, "../fixtures/scholarly", name), "utf8"));
const q = (over: Partial<SearchQuery> = {}): SearchQuery => ({
  q: "machine learning arabic",
  field: "all",
  yearFrom: null,
  yearTo: null,
  type: null,
  openAccess: false,
  subject: null,
  page: 1,
  perPage: 10,
  providers: ["openalex", "crossref"],
  ...over,
});

describe("normalisation", () => {
  it("normalises DOIs and rejects junk", () => {
    expect(normalizeDoi("https://doi.org/10.1038/NATURE14539")).toBe("10.1038/nature14539");
    expect(normalizeDoi("doi: 10.1000/x.y")).toBe("10.1000/x.y");
    expect(normalizeDoi("10.1/short")).toBeNull();
    expect(normalizeDoi("")).toBeNull();
  });
  it("strips markup to plain text", () => {
    expect(plainText("<jats:title>Abstract</jats:title><jats:p>Deep &amp; wide <i>nets</i></jats:p>")).toBe(
      "Deep & wide nets",
    );
    expect(plainText("<script>alert(1)</script>ok")).toBe("alert(1) ok");
  });
  it("splits names", () => {
    expect(splitName("Enas Elgeldawi")).toEqual({ family: "Elgeldawi", given: "Enas" });
    expect(splitName("Smith, J.")).toEqual({ family: "Smith", given: "J." });
    expect(splitName("WHO")).toEqual({ literal: "WHO" });
  });
});

describe("OpenAlex (real fixture)", () => {
  const res = parseOpenAlexSearch(fx("openalex-search.json"));
  it("parses works with verified metadata", () => {
    expect(res.total).toBeGreaterThan(1000);
    expect(res.works).toHaveLength(3);
    const w = res.works[0]!;
    expect(w.title).toBe("Hyperparameter Tuning for Machine Learning Algorithms Used for Arabic Sentiment Analysis");
    expect(w.doi).toBe("10.3390/informatics8040079");
    expect(w.year).toBe(2021);
    expect(w.authors[0]).toEqual({ family: "Elgeldawi", given: "Enas" });
    expect(w.venue).toBe("Informatics");
    expect(w.isOpenAccess).toBe(true);
    expect(w.oaUrl).toMatch(/^https:\/\//);
    expect(w.abstract?.startsWith("Machine learning models")).toBe(true);
    expect(w.sources).toEqual(["openalex"]);
  });
  it("rebuilds abstracts from the inverted index", () => {
    expect(rebuildAbstract({ world: [1], hello: [0] })).toBe("hello world");
    expect(rebuildAbstract(null)).toBeNull();
  });
  it("builds filtered URLs", () => {
    const u = new URL(
      openAlexUrl(q({ field: "title", yearFrom: 2019, yearTo: 2023, openAccess: true, type: "review", page: 2 })),
    );
    expect(u.searchParams.get("filter")).toBe(
      "title.search:machine learning arabic,publication_year:2019-2023,is_oa:true,type:review",
    );
    expect(u.searchParams.get("page")).toBe("2");
    const a = new URL(openAlexUrl(q({ field: "author", q: "Hinton, G" })));
    expect(a.searchParams.get("filter")).toBe("raw_author_name.search:Hinton  G");
  });
});

describe("Crossref (real fixture)", () => {
  it("parses search results", () => {
    const res = parseCrossrefSearch(fx("crossref-search.json"));
    expect(res.total).toBeGreaterThan(1000);
    const w = res.works[0]!;
    expect(w.doi).toBe("10.5220/0010969100003116");
    expect(w.type).toBe("conference");
    expect(w.authors[0]).toEqual({ family: "Boukhaled", given: "Mohamed-Amine" });
    expect(w.pages).toBe("489-495");
  });
  it("parses a DOI lookup", () => {
    const w = parseCrossrefItem(fx("crossref-doi.json").message)!;
    expect(w.title).toBe("Deep learning");
    expect(w.doi).toBe("10.1038/nature14539");
    expect(w.venue).toBe("Nature");
    expect(w.year).toBe(2015);
  });
  it("builds offset pagination and filters", () => {
    const u = new URL(crossrefUrl(q({ page: 3, perPage: 20, yearFrom: 2020, type: "thesis" })));
    expect(u.searchParams.get("offset")).toBe("40");
    expect(u.searchParams.get("filter")).toBe("from-pub-date:2020,type:dissertation");
  });
});

describe("PubMed (real fixture)", () => {
  it("parses esummary including collective authors and DOIs", () => {
    const works = parsePubmedSummaries(fx("pubmed-esummary.json"));
    expect(works).toHaveLength(3);
    const w = works[0]!;
    expect(w.externalIds.pmid).toBe("43118987");
    expect(w.doi).toBe("10.1016/s1473-3099(26)00528-1");
    expect(w.authors[0]).toEqual({ literal: "GBD 2023 Dengue Collaborators" });
    expect(w.venue).toBe("The Lancet. Infectious diseases");
    expect(w.url).toBe("https://pubmed.ncbi.nlm.nih.gov/43118987/");
  });
  it("builds Entrez terms with field tags and filters", () => {
    expect(pubmedTerm(q({ field: "author", q: 'Smith "J"', openAccess: true, type: "review" }))).toBe(
      "Smith  J[au] AND review[pt] AND free full text[sb]",
    );
    const u = new URL(pubmedSearchUrl(q({ yearFrom: 2018 })));
    expect(u.searchParams.get("mindate")).toBe("2018");
  });
});

describe("Unpaywall (real fixture) & Semantic Scholar", () => {
  it("returns only the legal best OA location", () => {
    const info = parseUnpaywall(fx("unpaywall-doi.json"));
    expect(info.isOa).toBe(true);
    expect(info.url).toMatch(/^https?:\/\//);
  });
  it("parses a Graph API paper (documented schema)", () => {
    const w = parseS2Paper({
      paperId: "abc",
      title: "Example",
      authors: [{ name: "Ada Lovelace" }],
      year: 2020,
      externalIds: { DOI: "10.1000/EX" },
      openAccessPdf: { url: "https://example.org/x.pdf" },
      publicationTypes: ["Review"],
      journal: { name: "J", volume: " 3 ", pages: "1-2" },
    })!;
    expect(w).toMatchObject({
      doi: "10.1000/ex",
      type: "review",
      isOpenAccess: true,
      volume: "3",
      externalIds: { s2: "abc" },
    });
    expect(new URL(semanticScholarUrl(q({ openAccess: true }))).searchParams.has("openAccessPdf")).toBe(true);
  });
});

describe("merge & dedupe", () => {
  it("merges the same DOI across providers and keeps unique works", () => {
    const oa = parseOpenAlexSearch(fx("openalex-search.json")).works;
    const cr = parseCrossrefSearch(fx("crossref-search.json")).works;
    const dupe = { ...cr[0]!, sources: ["crossref" as const] };
    const copy = { ...oa[0]!, sources: ["crossref" as const], citationCount: 9999, abstract: null, key: oa[0]!.key };
    const merged = mergeResults([oa, [copy, dupe]]);
    const first = merged.find((w) => w.doi === oa[0]!.doi)!;
    expect(first.sources.sort()).toEqual(["crossref", "openalex"]);
    expect(first.citationCount).toBe(9999);
    expect(first.abstract).not.toBeNull();
    expect(merged.filter((w) => w.doi === dupe.doi)).toHaveLength(1);
  });
  it("matches works without DOI by title + year", () => {
    const base = { ...parseOpenAlexSearch(fx("openalex-search.json")).works[1]!, doi: null };
    const a = { ...base, key: "t:x|2020", year: 2020, title: "Same Title!" };
    const b = { ...base, key: "t:y|2020", year: 2020, title: "same title", sources: ["pubmed" as const] };
    expect(mergeResults([[a], [b]])).toHaveLength(1);
  });
});

describe("HTTP layer", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("retries once on 429 then reports rate_limited", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(fx("s2-429.json")), { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getJson("semanticscholar", "https://api.semanticscholar.org/test-429")).rejects.toMatchObject({
      kind: "rate_limited",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 20000);
  it("caches successful responses per URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const url = "https://api.openalex.org/cache-test";
    await getJson("openalex", url);
    await getJson("openalex", url);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("maps network failures to unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const err = (await getJson("crossref", "https://api.crossref.org/down").catch(
      (e: unknown) => e,
    )) as ProviderHttpError;
    expect(err).toBeInstanceOf(ProviderHttpError);
    expect(err.kind).toBe("unavailable");
  });
});
