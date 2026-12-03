"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { quoteSchema, servicePriceSchema, serviceSchema, type ServiceOutput } from "@/lib/validation/operations";

function toRow(v: ServiceOutput) {
  return {
    name_ar: v.nameAr,
    name_en: v.nameEn,
    slug: v.slug,
    category: v.category,
    description_ar: v.descriptionAr,
    description_en: v.descriptionEn,
    pricing_unit: v.pricingUnit,
    base_price: v.basePrice,
    estimated_days: v.estimatedDays,
    is_public: v.isPublic,
    is_active: v.isActive,
    sort_order: v.sortOrder,
  };
}

export async function saveServiceAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  const query = id
    ? auth.supabase.from("services").update(toRow(parsed.data)).eq("id", id).select("id").single()
    : auth.supabase.from("services").insert(toRow(parsed.data)).select("id").single();
  const { data, error } = await query;
  if (error || !data) return error?.code === "23505" ? fail("validation", { slug: "required" }) : dbFail(error);
  revalidatePath("/admin/services");
  return ok({ id: data.id });
}

export async function addPriceRuleAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = servicePriceSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.from("service_prices").insert({
    service_id: v.serviceId,
    academic_level: v.academicLevel,
    unit_price: v.unitPrice,
    min_price: v.minPrice,
    urgent_multiplier: v.urgentMultiplier,
    ...(v.validFrom ? { valid_from: v.validFrom } : {}),
    valid_to: v.validTo,
  });
  if (error) return dbFail(error);
  revalidatePath(`/admin/services/${v.serviceId}`);
  return ok();
}

export async function setPriceRuleActiveAction(
  ruleId: string,
  serviceId: string,
  active: boolean,
): Promise<ActionResult> {
  const auth = await authorize("services.manage");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(ruleId).success) return fail("invalid");
  const { error } = await auth.supabase.from("service_prices").update({ is_active: active }).eq("id", ruleId);
  if (error) return dbFail(error);
  revalidatePath(`/admin/services/${serviceId}`);
  return ok();
}

export type Quote = {
  pricingUnit: string;
  unitPrice: number;
  units: number;
  minPrice: number;
  urgentMultiplier: number;
  total: number;
};

/** Catalog prices are public; rate-limited per IP. RLS limits it to services the caller can see. */
export async function quotePriceAction(input: unknown): Promise<ActionResult<Quote>> {
  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const { limit, windowMs } = RATE_LIMITS.search;
  if (!(await rateLimit(`quote:${await clientIp()}`, limit, windowMs)).allowed) return fail("rateLimited");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quote_service_price", {
    p_service_id: parsed.data.serviceId,
    ...(parsed.data.academicLevel ? { p_level: parsed.data.academicLevel } : {}),
    p_units: parsed.data.units,
    p_urgent: parsed.data.urgent,
  });
  if (error) return dbFail(error);
  const row = data?.[0];
  if (!row) return fail("invalid");
  return ok({
    pricingUnit: row.pricing_unit,
    unitPrice: Number(row.unit_price),
    units: Number(row.units),
    minPrice: Number(row.min_price),
    urgentMultiplier: Number(row.urgent_multiplier),
    total: Number(row.total),
  });
}
