/**
 * Content Security Policy built per request in `src/proxy.ts`.
 *
 * Scripts: only those carrying the per-request nonce (Next.js and next-themes
 * receive it automatically) plus whatever they load ('strict-dynamic').
 * No 'unsafe-inline' for scripts in production.
 *
 * Styles keep 'unsafe-inline': Radix, Recharts and Sonner set `style=""`
 * attributes, which nonces cannot cover. Style injection cannot run code.
 */
export type CspOptions = {
  nonce: string;
  isDev: boolean;
  supabaseUrl?: string;
  upgradeInsecure?: boolean;
};

function originOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

export function buildCsp({ nonce, isDev, supabaseUrl, upgradeInsecure }: CspOptions): string {
  const supabase = originOf(supabaseUrl);
  const supabaseWs = supabase.replace(/^http/, "ws");
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    join("script-src 'self'", `'nonce-${nonce}'`, "'strict-dynamic'", isDev ? "'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    join("img-src 'self' data: blob:", supabase),
    "font-src 'self' data:",
    join("connect-src 'self'", supabase, supabaseWs),
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(upgradeInsecure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** 128-bit random nonce, base64. Works in the Edge and Node runtimes. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
