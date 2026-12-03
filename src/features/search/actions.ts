"use server";

import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

export type SearchResult = { kind: string; id: string; title: string; subtitle: string; href: string };

const querySchema = z.string().trim().min(2).max(100);

/** Global search across the modules the user can read (RLS-enforced via SECURITY INVOKER RPC). */
export async function globalSearchAction(query: string): Promise<ActionResult<SearchResult[]>> {
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return ok([]);

  const session = await getSession();
  if (!session?.isStaff) return fail("forbidden");

  const { limit, windowMs } = RATE_LIMITS.search;
  if (!(await rateLimit(`search:${session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("global_search", { p_query: parsed.data, p_limit: 5 });
  if (error) return fail("generic");
  return ok(data ?? []);
}
