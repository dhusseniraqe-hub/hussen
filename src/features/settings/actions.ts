"use server";

import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { SETTINGS_KEYS, settingsSchema } from "@/lib/validation/settings";

export async function saveSettingsAction(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.can("settings.manage")) return fail("forbidden");

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  const supabase = await createClient();
  const rows = (Object.keys(SETTINGS_KEYS) as (keyof typeof SETTINGS_KEYS)[]).map((field) => ({
    office_id: session.profile.office_id,
    key: SETTINGS_KEYS[field],
    value: parsed.data[field],
    is_public: SETTINGS_KEYS[field].startsWith("office."),
    updated_by: session.userId,
  }));

  // Single statement → atomic. RLS re-checks settings.manage for every row.
  const { error } = await supabase.from("settings").upsert(rows, { onConflict: "office_id,key" });
  if (error) return fail("generic");

  revalidatePath("/admin/settings");
  return ok();
}
