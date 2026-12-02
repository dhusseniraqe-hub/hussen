import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { auditDownload, signDownloadUrl } from "@/lib/integrations/storage/admin-ops";
import { createClient } from "@/lib/supabase/server";

const BLOCKED = new Set(["pending", "infected", "error"]);

/**
 * Portal download. Visibility is decided by RLS on document_versions (own uploads +
 * customer-visible files of the student's orders); only then is a 60 s URL signed.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(versionId)) return new NextResponse("Not found", { status: 404 });
  const session = await getSession();
  if (!session || !session.profile.is_active) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(request.nextUrl.pathname)}`, request.url));
  }
  const supabase = await createClient();
  const { data: v } = await supabase
    .from("document_versions")
    .select("id, storage_path, file_name, scan_status")
    .eq("id", versionId)
    .maybeSingle();
  if (!v) return new NextResponse("Not found", { status: 404 });
  if (BLOCKED.has(v.scan_status)) return new NextResponse("Download blocked by malware scan status", { status: 423 });

  const url = await signDownloadUrl(v.storage_path, v.file_name);
  if (!url) return new NextResponse("Unavailable", { status: 503 });
  await auditDownload({
    officeId: session.profile.office_id,
    actorId: session.userId,
    versionId: v.id,
    fileName: v.file_name,
  }).catch(() => undefined);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
