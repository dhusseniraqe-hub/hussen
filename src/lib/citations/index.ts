import "server-only";
import { Cite, plugins } from "@citation-js/core";
import "@citation-js/plugin-bibtex";
import "@citation-js/plugin-csl";
import "@citation-js/plugin-ris";
import { safeCell } from "@/lib/files/tabular";
import type { ScholarlyWork } from "@/lib/scholarly/types";
import chicago from "./styles/chicago";
import ieee from "./styles/ieee";
import mla from "./styles/mla";

/*
 * Citation formatting with the Citation Style Language (citeproc via citation-js).
 * APA 7, Vancouver and Harvard ship with citation-js; MLA, Chicago (author-date) and IEEE
 * are vendored official CSL styles. Output is plain text (never HTML) to avoid XSS.
 */
export { CITATION_STYLE_IDS as CITATION_STYLES } from "./styles-list";
import type { CitationStyleId } from "./styles-list";
export type CitationStyle = CitationStyleId;

const TEMPLATE: Record<CitationStyle, string> = {
  apa: "apa",
  mla: "bahith-mla",
  harvard: "harvard1",
  chicago: "bahith-chicago",
  ieee: "bahith-ieee",
  vancouver: "vancouver",
};

let registered = false;
function ensureStyles() {
  if (registered) return;
  const cfg = plugins.config.get("@csl") as unknown as { styles: { add: (name: string, xml: string) => void } };
  cfg.styles.add("bahith-mla", mla);
  cfg.styles.add("bahith-chicago", chicago);
  cfg.styles.add("bahith-ieee", ieee);
  registered = true;
}

export type CslItem = {
  id: string;
  type: string;
  title: string;
  author?: { given?: string; family?: string; literal?: string }[];
  issued?: { "date-parts": number[][] };
  "container-title"?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  page?: string;
  DOI?: string;
  URL?: string;
  abstract?: string;
  language?: string;
  PMID?: string;
};

const CSL_TYPE: Record<ScholarlyWork["type"], string> = {
  article: "article-journal",
  review: "article-journal",
  book: "book",
  chapter: "chapter",
  thesis: "thesis",
  conference: "paper-conference",
  preprint: "article",
  dataset: "dataset",
  report: "report",
  other: "article",
};

/** Map verified provider metadata to CSL-JSON. Missing fields stay missing — nothing is invented. */
export function workToCsl(w: ScholarlyWork): CslItem {
  const item: CslItem = { id: w.key, type: CSL_TYPE[w.type], title: w.title };
  if (w.authors.length)
    item.author = w.authors.map((a) => (a.literal ? { literal: a.literal } : { family: a.family, given: a.given }));
  if (w.year) item.issued = { "date-parts": [[w.year]] };
  if (w.venue) item["container-title"] = w.venue;
  if (w.publisher) item.publisher = w.publisher;
  if (w.volume) item.volume = w.volume;
  if (w.issue) item.issue = w.issue;
  if (w.pages) item.page = w.pages;
  if (w.doi) item.DOI = w.doi;
  else if (w.url) item.URL = w.url;
  if (w.language) item.language = w.language;
  if (w.externalIds.pmid) item.PMID = w.externalIds.pmid;
  return item;
}

export function formatBibliography(items: CslItem[], style: CitationStyle): string[] {
  if (items.length === 0) return [];
  ensureStyles();
  return items.map((item) =>
    String(
      new Cite([item]).format("bibliography", { format: "text", template: TEMPLATE[style], lang: "en-US" }),
    ).trim(),
  );
}

export function formatInText(item: CslItem, style: CitationStyle): string {
  ensureStyles();
  return String(
    new Cite([item]).format("citation", { format: "text", template: TEMPLATE[style], lang: "en-US" } as never),
  ).trim();
}

export type ExportFormat = "bibtex" | "ris" | "csv";

export function exportReferences(items: CslItem[], format: ExportFormat): string {
  if (format === "bibtex") return String(new Cite(items).format("bibtex"));
  if (format === "ris") return String(new Cite(items).format("ris"));
  const header = ["title", "authors", "year", "container", "volume", "issue", "pages", "doi", "url"];
  const esc = (v: string | number) => {
    const s = String(safeCell(v));
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = items.map((i) =>
    [
      i.title,
      (i.author ?? []).map((a) => a.literal ?? [a.family, a.given].filter(Boolean).join(", ")).join("; "),
      i.issued?.["date-parts"]?.[0]?.[0] ?? "",
      i["container-title"] ?? "",
      i.volume ?? "",
      i.issue ?? "",
      i.page ?? "",
      i.DOI ?? "",
      i.URL ?? (i.DOI ? `https://doi.org/${i.DOI}` : ""),
    ]
      .map(esc)
      .join(","),
  );
  return "﻿" + [header.join(","), ...rows].join("\r\n") + "\r\n";
}
