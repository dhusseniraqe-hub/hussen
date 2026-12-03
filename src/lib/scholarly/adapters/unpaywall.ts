import { getJson } from "../http";
import { normalizeDoi } from "../normalize";

/*
 * Unpaywall — https://unpaywall.org/products/api. Requires a contact email
 * (UNPAYWALL_EMAIL). Only legal open-access locations are returned; we never
 * link to unauthorised copies.
 */
export type OaInfo = { isOa: boolean; url: string | null; license: string | null };

type UpResponse = {
  is_oa?: boolean;
  best_oa_location?: {
    url_for_pdf?: string | null;
    url?: string | null;
    url_for_landing_page?: string | null;
    license?: string | null;
  } | null;
};

export function parseUnpaywall(json: UpResponse): OaInfo {
  const loc = json.best_oa_location;
  return {
    isOa: Boolean(json.is_oa),
    url: loc?.url_for_pdf || loc?.url || loc?.url_for_landing_page || null,
    license: loc?.license ?? null,
  };
}

export function unpaywallEnabled() {
  return Boolean(process.env.UNPAYWALL_EMAIL);
}

export async function lookupUnpaywall(doi: string): Promise<OaInfo | null> {
  const d = normalizeDoi(doi);
  if (!d || !unpaywallEnabled()) return null;
  try {
    const json = await getJson<UpResponse>(
      "unpaywall",
      `https://api.unpaywall.org/v2/${encodeURIComponent(d)}?email=${encodeURIComponent(process.env.UNPAYWALL_EMAIL!)}`,
      { timeoutMs: 5000 },
    );
    return parseUnpaywall(json);
  } catch {
    return null;
  }
}
