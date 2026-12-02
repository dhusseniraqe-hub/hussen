import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/config/env";
import { serverEnv } from "@/config/env.server";
import type { Database } from "@/types/database";

/**
 * SERVICE ROLE client — bypasses RLS.
 * Use only in trusted server code after an explicit authorization check
 * (webhooks, AI usage ledger, scheduled jobs, admin bootstrap). Never in client code.
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
