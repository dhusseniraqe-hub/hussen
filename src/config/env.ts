import { z } from "zod";

/**
 * Public (browser-safe) environment. Values are inlined at build time, so each
 * variable must be referenced literally (process.env.NEXT_PUBLIC_X).
 */
/**
 * The Supabase project URL is the bare origin (https://<ref>.supabase.co). Dashboards
 * also show the Data API URL (…/rest/v1/); accept it but strip the path, otherwise
 * auth calls go to /rest/v1/auth/v1/… and fail with 404.
 */
export function normalizeSupabaseUrl<T extends string | undefined>(url: T): T {
  if (!url) return url;
  return url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/i, "") as T;
}

const publicSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_DEFAULT_LOCALE: z.enum(["ar", "en", "ku"]).default("ar"),
});

export type PublicEnv = z.infer<typeof publicSchema>;

let cached: PublicEnv | null = null;

export function publicEnv(): PublicEnv {
  if (cached) return cached;
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
    NEXT_PUBLIC_SUPABASE_URL: normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
    NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE || undefined,
  });
  if (!parsed.success) {
    throw new Error(
      `Invalid public environment variables. Copy .env.example to .env.local.\n${z.prettifyError(parsed.error)}`,
    );
  }
  cached = parsed.data;
  return cached;
}
