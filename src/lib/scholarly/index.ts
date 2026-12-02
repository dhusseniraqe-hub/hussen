import "server-only";
import { searchCrossref } from "./adapters/crossref";
import { searchOpenAlex } from "./adapters/openalex";
import { searchPubmed } from "./adapters/pubmed";
import { searchSemanticScholar } from "./adapters/semanticscholar";
import { lookupUnpaywall, unpaywallEnabled } from "./adapters/unpaywall";
import { ProviderHttpError } from "./http";
import { mergeResults } from "./merge";
import type { ProviderError, ProviderId, ProviderResult, SearchField, SearchQuery, SearchResponse } from "./types";

const ADAPTERS: Record<ProviderId, (q: SearchQuery) => Promise<ProviderResult>> = {
  openalex: searchOpenAlex,
  crossref: searchCrossref,
  semanticscholar: searchSemanticScholar,
  pubmed: searchPubmed,
};

/** Which search fields each provider can honour faithfully. */
export const PROVIDER_FIELDS: Record<ProviderId, SearchField[]> = {
  openalex: ["all", "title", "author", "doi"],
  crossref: ["all", "title", "author", "doi"],
  semanticscholar: ["all", "title", "doi"],
  pubmed: ["all", "title", "author", "doi"],
};

/**
 * Federated search: query the selected providers in parallel, tolerate individual
 * failures (reported in `errors`), merge + dedupe, then add legal open-access links
 * from Unpaywall for DOIs that lack one.
 */
export async function searchScholarly(q: SearchQuery): Promise<SearchResponse> {
  const providers = q.providers.filter((p) => PROVIDER_FIELDS[p].includes(q.field));
  const skipped: ProviderError[] = q.providers
    .filter((p) => !providers.includes(p))
    .map((provider) => ({ provider, kind: "unsupported" as const }));

  const settled = await Promise.allSettled(providers.map((p) => ADAPTERS[p](q)));
  const errors: ProviderError[] = [...skipped];
  const totals: SearchResponse["totals"] = {};
  const lists = settled.map((r, i) => {
    const provider = providers[i]!;
    if (r.status === "fulfilled") {
      totals[provider] = r.value.total;
      return r.value.works;
    }
    errors.push({
      provider,
      kind: r.reason instanceof ProviderHttpError && r.reason.kind !== "unavailable" ? r.reason.kind : "unavailable",
    });
    return [];
  });

  let works = mergeResults(lists);

  let enriched = false;
  if (unpaywallEnabled()) {
    const targets = works.filter((w) => w.doi && !w.oaUrl).slice(0, 15);
    const infos = await Promise.all(targets.map((w) => lookupUnpaywall(w.doi!)));
    targets.forEach((w, i) => {
      const info = infos[i];
      if (info) {
        w.isOpenAccess = info.isOa;
        if (info.url) w.oaUrl = info.url;
      }
    });
    enriched = targets.length > 0;
  }

  // Open-access filter is applied after enrichment so every provider is judged the same way.
  if (q.openAccess) works = works.filter((w) => w.isOpenAccess === true || Boolean(w.oaUrl));

  return { works, totals, errors, enrichedWithUnpaywall: enriched };
}

export { normalizeDoi } from "./normalize";
export type { ScholarlyWork, SearchQuery, SearchResponse, ProviderId } from "./types";
