/**
 * Office contact channels (public settings) → safe outbound links.
 * Values are entered by office managers; anything that does not parse yields null
 * (the channel is then simply not shown — never a broken link).
 */

export type ContactChannels = {
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  telegram: string | null;
};

/** Digits for wa.me: international format; Iraqi local mobiles (07XXXXXXXXX) become 9647XXXXXXXXX. */
export function whatsappNumber(raw: string | null | undefined): string | null {
  let d = (raw ?? "").replace(/[\s()-]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^07\d{9}$/.test(d)) d = `964${d.slice(1)}`;
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

export function whatsappLink(raw: string | null | undefined): string | null {
  const n = whatsappNumber(raw);
  return n ? `https://wa.me/${n}` : null;
}

/** Telegram username (with or without "@", or a t.me link) → https://t.me/<username>. */
export function telegramUsername(raw: string | null | undefined): string | null {
  const v = (raw ?? "")
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t|telegram)\.me\//i, "")
    .replace(/^@/, "")
    .replace(/\/$/, "");
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v) ? v : null;
}

export function telegramLink(raw: string | null | undefined): string | null {
  const u = telegramUsername(raw);
  return u ? `https://t.me/${u}` : null;
}

export function mailtoLink(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) ? `mailto:${v}` : null;
}

export function telLink(raw: string | null | undefined): string | null {
  const v = (raw ?? "").replace(/[\s()-]/g, "");
  return /^\+?\d{7,20}$/.test(v) ? `tel:${v}` : null;
}

export function hasAnyChannel(c: ContactChannels): boolean {
  return Boolean(whatsappLink(c.whatsapp) || telegramLink(c.telegram) || mailtoLink(c.email) || telLink(c.phone));
}
