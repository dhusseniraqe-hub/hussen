"use server";

import { cookies } from "next/headers";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { ENABLED_LOCALES, LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";

export async function setLocaleAction(locale: string): Promise<ActionResult> {
  if (!ENABLED_LOCALES.includes(locale as Locale)) return fail("invalid");
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  // Persist for signed-in users (RLS: users may update their own profile).
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) await supabase.from("profiles").update({ locale }).eq("id", data.user.id);
  } catch {
    /* preference cookie is enough when Supabase is unavailable */
  }
  return ok();
}
