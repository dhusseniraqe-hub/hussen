import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { auditDownload, signDownloadUrl } from "@/lib/integrations/storage/admin-ops";
import { createClient } from "@/lib/supabase/server";

const BLOCKED = new Set(["pending", "infected", "error"]);

/**
 * Ready-made research download. `ready_research_file` returns the current file only
 * to buyers (or catalogue staff); only then is a 60 s URL signed and the download audited.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const session = await getSession();
  if (!session || !session.profile.is_active) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`/ready-research/${id}`)}`, request.url));
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("ready_research_file", { p_id: id });
  const file = data?.[0];
  if (!file) return new NextResponse("Not found", { status: 404 });
  if (BLOCKED.has(file.scan_status))
    return new NextResponse("Download blocked by malware scan status", { status: 423 });

  const url = await signDownloadUrl(file.storage_path, file.file_name);
  if (!url) return new NextResponse("Unavailable", { status: 503 });
  await auditDownload({
    officeId: session.profile.office_id,
    actorId: session.userId,
    versionId: file.version_id,
    fileName: file.file_name,
  }).catch(() => undefined);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
