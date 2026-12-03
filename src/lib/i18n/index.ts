import ar, { type Dictionary } from "./dictionaries/ar";
import en from "./dictionaries/en";
import ku from "./dictionaries/ku";
import type { Locale } from "./config";

export type { Dictionary };

const DICTIONARIES: Record<Locale, Dictionary> = { ar, en, ku };

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
