import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function loadSettings(): Promise<Record<string, unknown>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("settings").select("key, value");
  if (error) throw new Error("settings_query_failed");
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
}
