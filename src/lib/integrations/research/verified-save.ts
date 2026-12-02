import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

/**
 * Persist a reference as VERIFIED. Callers must have (1) authorised the user and
 * (2) obtained the metadata from a scholarly provider server-side, never from the browser.
 */
export async function saveVerifiedReference(opts: {
  ownerId: string;
  csl: Json;
  doi: string;
  title: string;
  providers: string[];
  projectId: string | null;
}): Promise<string> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("save_verified_reference", {
    p_owner: opts.ownerId,
    p_csl: opts.csl,
    p_doi: opts.doi,
    p_title: opts.title,
    p_providers: opts.providers,
    ...(opts.projectId ? { p_project_id: opts.projectId } : {}),
  });
  if (error || !data) throw new Error(error?.code === "42501" ? "forbidden" : "save_failed");
  return data;
}
