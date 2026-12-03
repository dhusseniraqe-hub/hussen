import "server-only";
import { headers } from "next/headers";

/** Best-effort client IP (Vercel / reverse proxy headers). Used only for rate-limit keys. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "unknown";
}
