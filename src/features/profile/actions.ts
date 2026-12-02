"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { fieldErrors } from "@/lib/validation/auth";
import { profileSchema } from "@/lib/validation/profile";
import { createClient } from "@/lib/supabase/server";

export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return fail("unauthenticated");

  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;

  const supabase = await createClient();
  // The id filter is defence in depth; RLS + the guard trigger already restrict
  // users to their own row and non-privileged columns.
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: v.fullName,
      phone: v.phone,
      locale: v.locale,
      university_id: v.universityId,
      department_id: v.departmentId,
      academic_level: v.academicLevel,
    })
    .eq("id", session.userId);
  if (error) return fail("generic");

  (await cookies()).set(LOCALE_COOKIE, v.locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath("/", "layout");
  return ok();
}
