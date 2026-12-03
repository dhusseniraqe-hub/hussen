import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function loadProfileOptions() {
  const supabase = await createClient();
  const [universities, departments] = await Promise.all([
    supabase.from("universities").select("id, name_ar, name_en").eq("is_active", true).order("name_ar"),
    supabase.from("departments").select("id, university_id, name_ar, name_en").eq("is_active", true).order("name_ar"),
  ]);
  return { universities: universities.data ?? [], departments: departments.data ?? [] };
}

export type ProfileOptions = Awaited<ReturnType<typeof loadProfileOptions>>;
