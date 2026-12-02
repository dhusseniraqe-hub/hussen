import "server-only";
import { norm, phoneKey, type ImportEntity, type LookupContext } from "@/lib/import/entities";
import { todayInBaghdad } from "@/lib/i18n/dates";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Loads the lookups and existing duplicate keys an import needs (all RLS-scoped). */
export async function loadLookupContext(supabase: Supa, entity: ImportEntity): Promise<LookupContext> {
  const ctx: LookupContext = {
    today: todayInBaghdad(),
    universities: new Map(),
    services: new Map(),
    customers: new Map(),
    existingKeys: new Set(),
  };

  if (entity === "customers") {
    const [unis, existing] = await Promise.all([
      supabase.from("universities").select("id, name_ar, name_en"),
      supabase.from("customers").select("phone, email").limit(20000),
    ]);
    for (const u of unis.data ?? []) {
      ctx.universities.set(norm(u.name_ar), u.id);
      if (u.name_en) ctx.universities.set(norm(u.name_en), u.id);
    }
    for (const c of existing.data ?? []) {
      if (c.phone && phoneKey(c.phone)) ctx.existingKeys.add(phoneKey(c.phone));
      if (c.email) ctx.existingKeys.add(`mail:${c.email.toLowerCase()}`);
    }
  }

  if (entity === "orders") {
    const [custs, svcs, existing] = await Promise.all([
      supabase.from("customers").select("id, customer_number, phone").is("archived_at", null).limit(20000),
      supabase.from("services").select("id, slug, name_ar, name_en"),
      supabase.from("orders").select("customer_id, title, order_date").limit(50000),
    ]);
    for (const c of custs.data ?? []) {
      if (c.customer_number) ctx.customers.set(c.customer_number.toUpperCase(), c.id);
      if (c.phone && phoneKey(c.phone)) ctx.customers.set(phoneKey(c.phone), c.id);
    }
    for (const s of svcs.data ?? []) {
      ctx.services.set(s.slug, s.id);
      ctx.services.set(norm(s.name_ar), s.id);
      if (s.name_en) ctx.services.set(norm(s.name_en), s.id);
    }
    for (const o of existing.data ?? [])
      ctx.existingKeys.add(`order:${o.customer_id}|${norm(o.title)}|${o.order_date}`);
  }

  if (entity === "sources") {
    const { data } = await supabase.from("research_sources").select("doi, title, year").limit(50000);
    for (const s of data ?? []) {
      if (s.doi) ctx.existingKeys.add(`doi:${s.doi.toLowerCase()}`);
      ctx.existingKeys.add(`src:${norm(s.title)}|${s.year ?? ""}`);
    }
  }
  return ctx;
}
