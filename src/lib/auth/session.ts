import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import { isPermission, isStaffRole, type Permission } from "./permissions";

export type Profile = Tables<"profiles">;

export type SessionContext = {
  userId: string;
  email: string | null;
  profile: Profile;
  roles: string[];
  permissions: ReadonlySet<Permission>;
  isStaff: boolean;
  aal: { current: string | null; next: string | null };
  /** Staff whose office policy requires MFA and who have not passed it this session. */
  needsMfa: boolean;
  can: (permission: Permission) => boolean;
};

/**
 * Resolves the authenticated user, profile, roles and effective permissions.
 * Permissions come from the database (public.my_permissions), which already
 * applies the office MFA policy using the JWT `aal` claim — so the UI can never
 * grant more than RLS will allow. Cached per request.
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return null; // Supabase not configured
  }

  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) return null;
  const user = userData.user;

  const [profileRes, rolesRes, permsRes, aalRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.rpc("my_roles"),
    supabase.rpc("my_permissions"),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (!profileRes.data) return null;

  const roles = rolesRes.data ?? [];
  const permissions = new Set((permsRes.data ?? []).filter(isPermission));
  const isStaff = roles.some(isStaffRole);
  const aal = { current: aalRes.data?.currentLevel ?? null, next: aalRes.data?.nextLevel ?? null };
  const needsMfa = isStaff && profileRes.data.is_active && aal.current !== "aal2" && !permissions.has("dashboard.view");

  return {
    userId: user.id,
    email: user.email ?? null,
    profile: profileRes.data,
    roles,
    permissions,
    isStaff,
    aal,
    needsMfa,
    can: (p) => permissions.has(p),
  };
});

function loginRedirect(next: string): never {
  redirect(`/login?next=${encodeURIComponent(next)}`);
}

export async function requireUser(next = "/"): Promise<SessionContext> {
  const session = await getSession();
  if (!session) loginRedirect(next);
  if (!session.profile.is_active) redirect("/auth/signout?reason=inactive");
  return session;
}

/** Gate for every /admin route: staff role + satisfied MFA policy. */
export async function requireStaff(next = "/admin"): Promise<SessionContext> {
  const session = await requireUser(next);
  if (!session.isStaff) redirect("/portal");
  if (session.needsMfa) redirect(`/auth/mfa?next=${encodeURIComponent(next)}`);
  return session;
}

export async function requirePortalUser(next = "/portal"): Promise<SessionContext> {
  return requireUser(next);
}

/** Home route for a signed-in user. */
export function homeFor(session: SessionContext): string {
  return session.isStaff ? "/admin" : "/portal";
}
