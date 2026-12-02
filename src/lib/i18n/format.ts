import { CURRENCY, LOCALE_META, TIME_ZONE, type Locale } from "./config";

/** Replace {name} placeholders. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/** IQD has no fractional unit in practice; amounts are shown as whole dinars. */
export function formatMoney(amount: number | string | null | undefined, locale: Locale, currency = CURRENCY) {
  const value = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  return new Intl.NumberFormat(LOCALE_META[locale].intl, {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "IQD" ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number, locale: Locale) {
  return new Intl.NumberFormat(LOCALE_META[locale].intl).format(value);
}

export function formatDate(value: string | Date | null | undefined, locale: Locale, withTime = false) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}
