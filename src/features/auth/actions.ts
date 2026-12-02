"use server";

import { publicEnv } from "@/config/env";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { isStaffRole } from "@/lib/auth/permissions";
import { getLocale } from "@/lib/i18n/server";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/utils";
import {
  fieldErrors,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

/** Error codes are dictionary keys under t.auth.errors */
type AuthErrorKey =
  "invalidCredentials" | "emailNotConfirmed" | "rateLimited" | "generic" | "inactive" | "notConfigured";

async function limited(action: keyof typeof RATE_LIMITS, subject = ""): Promise<boolean> {
  const { limit, windowMs } = RATE_LIMITS[action];
  const res = await rateLimit(`${action}:${await clientIp()}:${subject}`, limit, windowMs);
  return !res.allowed;
}

async function supabaseOrNull() {
  try {
    return await createClient();
  } catch {
    return null;
  }
}

export async function signInAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return fail("generic", fieldErrors(parsed.error));
  const { email, password, next } = parsed.data;

  if (await limited("login", email)) return fail("rateLimited" satisfies AuthErrorKey);

  const supabase = await supabaseOrNull();
  if (!supabase) return fail("notConfigured" satisfies AuthErrorKey);

  const { data: signIn, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !signIn.user) {
    const key: AuthErrorKey =
      error?.code === "email_not_confirmed"
        ? "emailNotConfirmed"
        : error?.status === 429
          ? "rateLimited"
          : error?.code === "invalid_credentials" || error?.status === 400
            ? "invalidCredentials"
            : "generic";
    return fail(key);
  }

  // Use the same client (it now holds the fresh session) to resolve profile & roles.
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("is_active").eq("id", signIn.user.id).maybeSingle(),
    supabase.rpc("my_roles"),
  ]);
  if (!profile) return fail("generic" satisfies AuthErrorKey);
  if (!profile.is_active) {
    await supabase.auth.signOut();
    return fail("inactive" satisfies AuthErrorKey);
  }

  const isStaff = (roles ?? []).some(isStaffRole);
  const home = isStaff ? "/admin" : "/portal";
  const target = safeRedirectPath(next, home);
  // Portal users are never sent into /admin.
  const redirectTo = !isStaff && target.startsWith("/admin") ? home : target;
  return ok({ redirectTo });
}

export async function signUpAction(
  input: unknown,
): Promise<ActionResult<{ needsConfirmation: boolean; redirectTo?: string }>> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return fail("generic", fieldErrors(parsed.error));
  const { email, password, fullName, accountType } = parsed.data;

  if (await limited("register")) return fail("rateLimited" satisfies AuthErrorKey);

  const supabase = await supabaseOrNull();
  if (!supabase) return fail("notConfigured" satisfies AuthErrorKey);

  const locale = await getLocale();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_APP_URL}/auth/callback?next=/portal`,
      // account_type is restricted to student|researcher by the DB trigger; staff roles are never taken from here.
      data: { full_name: fullName, account_type: accountType, locale },
    },
  });

  if (error) {
    return fail(error.status === 429 ? "rateLimited" : "generic");
  }
  // When email confirmation is disabled Supabase returns a session immediately.
  if (data.session) return ok({ needsConfirmation: false, redirectTo: "/auth/continue" });
  return ok({ needsConfirmation: true });
}

export async function forgotPasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("generic", fieldErrors(parsed.error));

  if (await limited("passwordReset", parsed.data.email)) return fail("rateLimited" satisfies AuthErrorKey);

  const supabase = await supabaseOrNull();
  if (!supabase) return fail("notConfigured" satisfies AuthErrorKey);

  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv().NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
  });
  // Always succeed to avoid revealing whether an email is registered.
  return ok();
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("generic", fieldErrors(parsed.error));

  const supabase = await supabaseOrNull();
  if (!supabase) return fail("notConfigured" satisfies AuthErrorKey);

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return fail("generic" satisfies AuthErrorKey);

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(error.status === 429 ? "rateLimited" : "generic");
  return ok({ redirectTo: "/auth/continue" });
}
