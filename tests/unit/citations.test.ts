import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CITATION_STYLES, exportReferences, formatBibliography, formatInText, workToCsl } from "@/lib/citations";
import { parseCrossrefItem } from "@/lib/scholarly/adapters/crossref";

const work = parseCrossrefItem(
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/scholarly/crossref-doi.json"), "utf8")).message,
)!;
const item = workToCsl(work);

describe("CSL citations (real Crossref metadata for 10.1038/nature14539)", () => {
  it("maps verified fields only", () => {
    expect(item).toMatchObject({
      type: "article-journal",
      title: "Deep learning",
      DOI: "10.1038/nature14539",
      "container-title": "Nature",
    });
    expect(item.author?.[0]).toEqual({ family: "LeCun", given: "Yann" });
  });

  it("formats all six styles", () => {
    const out = Object.fromEntries(CITATION_STYLES.map((s) => [s, formatBibliography([item], s)[0]!]));
    expect(out.apa).toBe(
      "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539",
    );
    expect(out.vancouver).toMatch(
      /^1\. LeCun Y, Bengio Y, Hinton G\. Deep learning\. Nature\. 2015;521\(7553\):436–44/,
    );
    expect(out.mla).toMatch(/^LeCun, Yann, et al\. “Deep Learning\.” Nature, vol\. 521, no\. 7553/);
    expect(out.ieee).toMatch(
      /^\[1\]\s*Y\. LeCun, Y\. Bengio, and G\. Hinton, “Deep learning,” Nature, vol\. 521, no\. 7553, pp\. 436–444/,
    );
    expect(out.chicago).toMatch(
      /^LeCun, Yann, Yoshua Bengio, and Geoffrey Hinton\. 2015\. “Deep Learning\.” Nature 521 \(7553\): 436–44/,
    );
    expect(out.harvard).toMatch(/LeCun, Y\., Bengio, Y\. and Hinton, G\. \(2015\)/);
  });

  it("formats in-text citations", () => {
    expect(formatInText(item, "apa")).toBe("(LeCun et al., 2015)");
    expect(formatInText(item, "ieee")).toBe("[1]");
  });

  it("exports BibTeX, RIS and CSV (formula-safe)", () => {
    expect(exportReferences([item], "bibtex")).toMatch(
      /@article\{LeCun2015Deep,[\s\S]*doi = \{10\.1038\/nature14539\}/,
    );
    expect(exportReferences([item], "ris")).toMatch(/TY {2}- JOUR[\s\S]*DO {2}- 10\.1038\/nature14539[\s\S]*ER {2}- /);
    const csv = exportReferences([{ ...item, title: "=HYPERLINK(1)" }], "csv");
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("LeCun, Yann; Bengio, Yoshua; Hinton, Geoffrey");
  });

  it("never fabricates missing fields", () => {
    const sparse = workToCsl({ ...work, volume: null, issue: null, pages: null, doi: null, url: null, venue: null });
    expect(sparse).not.toHaveProperty("volume");
    expect(sparse).not.toHaveProperty("DOI");
    expect(formatBibliography([sparse], "apa")[0]).toBe("LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning.");
  });
});
