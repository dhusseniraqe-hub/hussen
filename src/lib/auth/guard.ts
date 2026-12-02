import "server-only";
import { dbErrorKind, fail, type ActionResult } from "@/lib/actions";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { Permission } from "./permissions";
import { getSession, type SessionContext } from "./session";

type Authorized = { ok: true; session: SessionContext; supabase: Awaited<ReturnType<typeof createClient>> };

/**
 * Standard preamble for mutating Server Actions:
 * signed-in staff + ANY of the permissions + per-user rate limit.
 * The database re-checks everything through RLS and triggers.
 */
export async function authorize(anyOf: Permission | Permission[]): Promise<Authorized | ActionResult<never>> {
  const session = await getSession();
  const required = Array.isArray(anyOf) ? anyOf : [anyOf];
  if (!session || !session.profile.is_active || !required.some((p) => session.can(p))) return fail("forbidden");
  const { limit, windowMs } = RATE_LIMITS.mutation;
  if (!(await rateLimit(`mutation:${session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");
  return { ok: true, session, supabase: await createClient() };
}

export function isAuthorized(r: Authorized | ActionResult<never>): r is Authorized {
  return r.ok && "session" in r;
}

/** Map a PostgREST/Postgres error to a safe, translatable error code (never leak DB messages). */
export function dbFail(error: { code?: string } | null | undefined): ActionResult<never> {
  const kind = dbErrorKind(error?.code);
  return fail(kind === "unknown" ? "generic" : kind);
}
