import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { DEFAULT_LOCALE, ENABLED_LOCALES, LOCALE_COOKIE, LOCALE_META, resolveLocale, type Locale } from "./config";
import { getDictionary } from "./index";

/** Locale: cookie → Accept-Language → default (Arabic). */
export const getLocale = cache(async (): Promise<Locale> => {
  const cookieStore = await cookies();
  const fromCookie = cookieStore.get(LOCALE_COOKIE)?.value;
  if (fromCookie) return resolveLocale(fromCookie);

  const accept = (await headers()).get("accept-language") ?? "";
  const preferred = accept
    .split(",")
    .map((part) => part.split(";")[0]?.trim().slice(0, 2).toLowerCase())
    .find((code) => ENABLED_LOCALES.includes(code as Locale));
  return resolveLocale(preferred ?? DEFAULT_LOCALE);
});

export async function getI18n() {
  const locale = await getLocale();
  return { locale, dir: LOCALE_META[locale].dir, t: getDictionary(locale) };
}
