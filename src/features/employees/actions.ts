"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { employeeSchema } from "@/lib/validation/operations";

export async function saveEmployeeAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("employees.manage");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = employeeSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const row = {
    full_name: v.fullName,
    job_title: v.jobTitle,
    phone: v.phone,
    email: v.email,
    hire_date: v.hireDate,
    base_salary: v.baseSalary,
    profile_id: v.profileId,
    is_active: v.isActive,
    notes: v.notes,
  };
  const { data, error } = id
    ? await auth.supabase.from("employees").update(row).eq("id", id).select("id").single()
    : await auth.supabase.from("employees").insert(row).select("id").single();
  if (error || !data) return error?.code === "23505" ? fail("validation", { profileId: "required" }) : dbFail(error);
  revalidatePath("/admin/employees");
  return ok({ id: data.id });
}
