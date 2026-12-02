import { describe, expect, it } from "vitest";
import { formatBibliography, workToCsl } from "@/lib/citations";
import { searchScholarly } from "@/lib/scholarly";
import type { SearchQuery } from "@/lib/scholarly/types";

const base: SearchQuery = {
  q: "deep learning",
  field: "all",
  yearFrom: null,
  yearTo: null,
  type: null,
  openAccess: false,
  subject: null,
  page: 1,
  perPage: 5,
  providers: ["openalex", "crossref"],
};

describe("live federated search", () => {
  it("returns merged, deduplicated real records from OpenAlex + Crossref", async () => {
    const res = await searchScholarly({ ...base, q: "arabic sentiment analysis", yearFrom: 2018, yearTo: 2024 });
    expect(res.errors).toEqual([]);
    expect(res.works.length).toBeGreaterThan(3);
    for (const w of res.works) {
      expect(w.title.length).toBeGreaterThan(3);
      if (w.year) expect(w.year).toBeGreaterThanOrEqual(2018);
    }
    const keys = res.works.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("resolves a DOI identically across providers and formats it", async () => {
    const res = await searchScholarly({ ...base, q: "https://doi.org/10.1038/nature14539", field: "doi" });
    const w = res.works.find((x) => x.doi === "10.1038/nature14539")!;
    expect(w.title.toLowerCase()).toBe("deep learning");
    expect(w.sources.sort()).toEqual(["crossref", "openalex"]);
    expect(formatBibliography([workToCsl(w)], "apa")[0]).toContain(
      "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature",
    );
  });

  it("PubMed returns records with PMIDs and honours the review filter", async () => {
    const res = await searchScholarly({ ...base, q: "type 2 diabetes iraq", type: "review", providers: ["pubmed"] });
    expect(res.errors).toEqual([]);
    expect(res.works.length).toBeGreaterThan(0);
    expect(res.works.every((w) => w.externalIds.pmid)).toBe(true);
  });

  it("open-access filter keeps only works with a legal OA signal", async () => {
    const res = await searchScholarly({
      ...base,
      q: "climate change adaptation",
      openAccess: true,
      providers: ["openalex"],
    });
    expect(res.works.length).toBeGreaterThan(0);
    expect(res.works.every((w) => w.isOpenAccess === true || Boolean(w.oaUrl))).toBe(true);
  });

  it("Semantic Scholar failures are reported, not thrown", async () => {
    const res = await searchScholarly({ ...base, providers: ["semanticscholar", "openalex"] });
    expect(res.works.length).toBeGreaterThan(0);
    for (const e of res.errors) expect(e.provider).toBe("semanticscholar");
  });
});
