import { admin } from "./helpers";

const OFFICE = "00000000-0000-4000-8000-000000000001";

/**
 * Run the stack suite with PRODUCTION security settings: the dev seed turns
 * staff MFA off for local convenience; the migration default (and production) is on.
 * Returns a teardown that restores the previous value.
 */
export default async function globalSetup() {
  const db = admin();
  const key = "security.admin_mfa_required";
  const { data } = await db.from("settings").select("value").eq("office_id", OFFICE).eq("key", key).single();
  const previous = data?.value ?? false;
  const { error } = await db.from("settings").update({ value: true }).eq("office_id", OFFICE).eq("key", key);
  if (error) throw error;
  return async () => {
    await db.from("settings").update({ value: previous }).eq("office_id", OFFICE).eq("key", key);
  };
}
