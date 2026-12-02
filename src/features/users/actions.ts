"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorKind, fail, ok, type ActionResult } from "@/lib/actions";
import { ROLES } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const roleInput = z.object({ userId: z.uuid(), role: z.enum(ROLES) });
const activeInput = z.object({ userId: z.uuid(), active: z.boolean() });

/** Server-side guard; the database (assign_role/revoke_role) re-checks every rule. */
async function guard(): Promise<ActionResult | null> {
  const session = await getSession();
  if (!session?.can("users.manage")) return fail("forbidden");
  const { limit, windowMs } = RATE_LIMITS.mutation;
  if (!(await rateLimit(`users:${session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");
  return null;
}

function mapError(error: { code?: string; message?: string }): ActionResult {
  if (error.message?.includes("last super admin")) return fail("lastSuperAdmin");
  const kind = dbErrorKind(error.code);
  return fail(kind === "forbidden" ? "forbidden" : "generic");
}

export async function assignRoleAction(input: unknown): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const parsed = roleInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_role", { p_user_id: parsed.data.userId, p_role_code: parsed.data.role });
  if (error) return mapError(error);
  revalidatePath("/admin/users");
  return ok();
}

export async function revokeRoleAction(input: unknown): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const parsed = roleInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_role", { p_user_id: parsed.data.userId, p_role_code: parsed.data.role });
  if (error) return mapError(error);
  revalidatePath("/admin/users");
  return ok();
}

export async function setUserActiveAction(input: unknown): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const parsed = activeInput.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_active", {
    p_user_id: parsed.data.userId,
    p_active: parsed.data.active,
  });
  if (error) return mapError(error);
  revalidatePath("/admin/users");
  return ok();
}
