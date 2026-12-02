import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listServices() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .select(
      "id, slug, category, name_ar, name_en, pricing_unit, base_price, estimated_days, is_public, is_active, sort_order",
    )
    .order("sort_order")
    .order("name_ar");
  if (error) throw new Error("services_query_failed");
  return data ?? [];
}

export async function getService(id: string) {
  const supabase = await createClient();
  const [{ data: service }, { data: rules }] = await Promise.all([
    supabase.from("services").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("service_prices")
      .select("*")
      .eq("service_id", id)
      .order("is_active", { ascending: false })
      .order("valid_from", { ascending: false }),
  ]);
  if (!service) return null;
  return { service, rules: rules ?? [] };
}

/** Active services for pickers (order form). */
export async function serviceOptions() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("services")
    .select("id, name_ar, name_en, pricing_unit, base_price")
    .eq("is_active", true)
    .order("sort_order");
  return data ?? [];
}
export type ServiceOption = Awaited<ReturnType<typeof serviceOptions>>[number];
