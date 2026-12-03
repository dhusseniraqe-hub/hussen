/** Provider-neutral scholarly record. Every field comes from a provider response — nothing is synthesised. */
export type Author = { given?: string; family?: string; literal?: string };

export type WorkType =
  "article" | "review" | "book" | "chapter" | "thesis" | "conference" | "preprint" | "dataset" | "report" | "other";

export type ProviderId = "openalex" | "crossref" | "semanticscholar" | "pubmed";
export const PROVIDERS: readonly ProviderId[] = ["openalex", "crossref", "semanticscholar", "pubmed"];

export type ScholarlyWork = {
  key: string; // dedupe key: doi:<doi> or t:<normalised title>|<year>
  title: string;
  authors: Author[];
  year: number | null;
  venue: string | null;
  publisher: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  doi: string | null;
  abstract: string | null;
  type: WorkType;
  citationCount: number | null;
  url: string | null; // landing page
  oaUrl: string | null; // legal open-access copy, if the provider reports one
  isOpenAccess: boolean | null;
  language: string | null;
  sources: ProviderId[];
  externalIds: Partial<Record<"openalex" | "s2" | "pmid" | "pmcid", string>>;
};

export type SearchField = "all" | "title" | "author" | "doi";

export type SearchQuery = {
  q: string;
  field: SearchField;
  yearFrom: number | null;
  yearTo: number | null;
  type: WorkType | null;
  openAccess: boolean;
  subject: string | null;
  page: number;
  perPage: number;
  providers: ProviderId[];
};

export type ProviderResult = { works: ScholarlyWork[]; total: number | null };

export type ProviderError = {
  provider: ProviderId;
  kind: "rate_limited" | "unavailable" | "bad_response" | "unsupported";
};

export type SearchResponse = {
  works: ScholarlyWork[];
  totals: Partial<Record<ProviderId, number | null>>;
  errors: ProviderError[];
  enrichedWithUnpaywall: boolean;
};
