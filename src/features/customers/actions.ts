"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { customerSchema, linkCustomerSchema, type CustomerOutput } from "@/lib/validation/operations";

function toRow(v: CustomerOutput) {
  return {
    full_name: v.fullName,
    phone: v.phone,
    whatsapp: v.whatsapp,
    email: v.email,
    university_id: v.universityId,
    department_id: v.departmentId,
    specialization: v.specialization,
    academic_level: v.academicLevel,
    study_year: v.studyYear,
    city: v.city,
    source: v.source,
    internal_notes: v.internalNotes,
  };
}

export async function createCustomerAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("customers.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  const { data, error } = await auth.supabase.from("customers").insert(toRow(parsed.data)).select("id").single();
  if (error || !data) return dbFail(error);
  revalidatePath("/admin/customers");
  return ok({ id: data.id });
}

export async function updateCustomerAction(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("customers.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  const { data, error } = await auth.supabase.from("customers").update(toRow(parsed.data)).eq("id", id).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath(`/admin/customers/${id}`);
  return ok({ id });
}

export async function setCustomerArchivedAction(id: string, archived: boolean): Promise<ActionResult> {
  const auth = await authorize("customers.archive");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("customers")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${id}`);
  return ok();
}

export async function linkPortalAccountAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("customers.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = linkCustomerSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  const { data: profile } = await auth.supabase
    .from("profiles")
    .select("id")
    .eq("email", parsed.data.email)
    .in("account_type", ["student", "researcher"])
    .maybeSingle();
  if (!profile) return fail("notFound");

  const { data, error } = await auth.supabase
    .from("customers")
    .update({ profile_id: profile.id })
    .eq("id", parsed.data.customerId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath(`/admin/customers/${parsed.data.customerId}`);
  return ok();
}

export async function unlinkPortalAccountAction(customerId: string): Promise<ActionResult> {
  const auth = await authorize("customers.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(customerId).success) return fail("invalid");
  const { error } = await auth.supabase.from("customers").update({ profile_id: null }).eq("id", customerId);
  if (error) return dbFail(error);
  revalidatePath(`/admin/customers/${customerId}`);
  return ok();
}

/** Lightweight lookup for the order form customer picker. */
export async function searchCustomersAction(
  q: string,
): Promise<ActionResult<{ id: string; full_name: string; customer_number: string | null; phone: string | null }[]>> {
  const auth = await authorize(["customers.read"]);
  if (!isAuthorized(auth)) return auth;
  const term = q
    .replace(/[,()*%\\:"']/g, " ")
    .trim()
    .slice(0, 60);
  let query = auth.supabase
    .from("customers")
    .select("id, full_name, customer_number, phone")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(10);
  if (term) query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,customer_number.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) return dbFail(error);
  return ok(data ?? []);
}
