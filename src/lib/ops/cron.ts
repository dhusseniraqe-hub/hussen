import { createHash, timingSafeEqual } from "node:crypto";

/** Scheduled jobs. Each calls a SECURITY DEFINER function that allows the service role. */
export const CRON_JOBS = {
  "expire-subscriptions": "expire_subscriptions",
  "expire-quotations": "expire_quotations",
  "purge-rate-limits": "purge_rate_limits",
} as const;
export type CronJob = keyof typeof CRON_JOBS;

export const isCronJob = (v: string): v is CronJob => Object.hasOwn(CRON_JOBS, v);

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Without a configured
 * secret (≥ 16 chars) cron endpoints are disabled. Constant-time comparison.
 */
export function cronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
