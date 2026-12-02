export const LOCALES = ["ar", "en", "ku"] as const;
export type Locale = (typeof LOCALES)[number];

/** Locales offered in the UI. Add "ku" once src/lib/i18n/dictionaries/ku.ts is translated. */
export const ENABLED_LOCALES: readonly Locale[] = ["ar", "en"];

export const DEFAULT_LOCALE: Locale = "ar";
export const LOCALE_COOKIE = "bahith_locale";

export const LOCALE_META: Record<Locale, { dir: "rtl" | "ltr"; label: string; intl: string }> = {
  ar: { dir: "rtl", label: "العربية", intl: "ar-IQ" },
  en: { dir: "ltr", label: "English", intl: "en-GB" },
  ku: { dir: "rtl", label: "کوردی", intl: "ckb-IQ" },
};

export const TIME_ZONE = "Asia/Baghdad";
export const CURRENCY = "IQD";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): Locale {
  return isLocale(value) && ENABLED_LOCALES.includes(value) ? value : DEFAULT_LOCALE;
}
