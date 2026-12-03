import "server-only";
import { formatBibliography, formatInText, type CitationStyle, type CslItem } from "@/lib/citations";
import { createClient } from "@/lib/supabase/server";

export async function myProjects() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("research_projects")
    .select("id, title, field, description, status, created_at")
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function searchQuota(): Promise<{ used: number; limit: number | null }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("search_quota");
  const q = (data ?? {}) as { used?: number; limit?: number | null };
  return { used: Number(q.used ?? 0), limit: q.limit ?? null };
}

export async function myReferences(projectId: string | null) {
  const supabase = await createClient();
  let query = supabase
    .from("saved_references")
    .select("id, title, doi, csl_json, project_id, verified, source_providers, notes, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (projectId === "none") query = query.is("project_id", null);
  else if (projectId) query = query.eq("project_id", projectId);
  const { data } = await query;
  return data ?? [];
}

/** Format saved references with CSL; a reference with invalid stored CSL is skipped, never patched up. */
export function formatSaved(rows: { id: string; csl_json: unknown }[], style: CitationStyle) {
  return rows.map((r) => {
    try {
      const item = { ...(r.csl_json as CslItem), id: r.id };
      return { id: r.id, text: formatBibliography([item], style)[0] ?? "", inText: formatInText(item, style) };
    } catch {
      return { id: r.id, text: "", inText: "" };
    }
  });
}
