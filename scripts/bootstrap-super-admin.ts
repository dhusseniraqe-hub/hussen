/**
 * Grants the Super Admin role to an EXISTING user (they must sign up first).
 * Uses the service role key, so run it only from a trusted machine:
 *
 *   npm run bootstrap:admin -- owner@example.com
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
 */
import { createClient } from "@supabase/supabase-js";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!email) throw new Error("Usage: npm run bootstrap:admin -- <email>");
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

  const admin = createClient(url, key, { auth: { persistSession: false } });

  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, office_id")
    .eq("email", email)
    .maybeSingle();
  if (error) throw error;
  if (!profile) throw new Error(`No profile for ${email}. Ask the user to register first.`);

  const { data: role } = await admin.from("roles").select("id").eq("code", "super_admin").single();
  if (!role) throw new Error("super_admin role missing — run migrations first");

  const { error: insertError } = await admin
    .from("user_roles")
    .upsert(
      { user_id: profile.id, role_id: role.id, office_id: profile.office_id },
      { onConflict: "user_id,role_id,office_id" },
    );
  if (insertError) throw insertError;

  await admin.from("profiles").update({ account_type: "staff" }).eq("id", profile.id);
  console.log(
    `✔ ${email} is now Super Admin. They will be asked to enroll TOTP on next /admin visit (if MFA is required).`,
  );
}

main().catch((err) => {
  console.error(`✖ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
