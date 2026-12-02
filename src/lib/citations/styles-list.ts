/** Client-safe list of supported citation styles (the formatter itself is server-only). */
export const CITATION_STYLE_IDS = ["apa", "mla", "harvard", "chicago", "ieee", "vancouver"] as const;
export type CitationStyleId = (typeof CITATION_STYLE_IDS)[number];
