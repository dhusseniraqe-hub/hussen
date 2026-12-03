import { NextResponse, type NextRequest } from "next/server";
import { exportReferences, type CslItem } from "@/lib/citations";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Export the caller's saved references (RLS: own rows only) as BibTeX, RIS or CSV. */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || !(session.can("research.use") || session.can("library.read"))) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const sp = request.nextUrl.searchParams;
  const format = sp.get("format");
  if (format !== "bibtex" && format !== "ris" && format !== "csv")
    return new NextResponse("Bad request", { status: 400 });
  const project = sp.get("project");
  const supabase = await createClient();
  let query = supabase.from("saved_references").select("id, csl_json").order("created_at").limit(2000);
  if (project === "none") query = query.is("project_id", null);
  else if (project && /^[0-9a-f-]{36}$/.test(project)) query = query.eq("project_id", project);
  const { data } = await query;
  const items = (data ?? []).map((r) => ({ ...(r.csl_json as unknown as CslItem), id: r.id }));
  const body = exportReferences(items, format);
  const ext = format === "bibtex" ? "bib" : format;
  const type =
    format === "csv" ? "text/csv" : format === "ris" ? "application/x-research-info-systems" : "application/x-bibtex";
  return new NextResponse(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="bahith-references.${ext}"`,
      "Cache-Control": "no-store",
    },
  });
}
