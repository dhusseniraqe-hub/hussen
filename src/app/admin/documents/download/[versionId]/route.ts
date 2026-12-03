import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { auditDownload } from "@/lib/integrations/storage/admin-ops";
import { createClient } from "@/lib/supabase/server";

const BLOCKED = new Set(["pending", "infected", "error"]);

/**
 * Secure download: RLS decides visibility, the scan verdict must allow it, then a
 * 60-second signed URL is issued and the download is audited.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(versionId)) return new NextResponse("Not found", { status: 404 });

  const session = await getSession();
  if (!session || !session.profile.is_active) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(request.nextUrl.pathname)}`, request.url));
  }

  const supabase = await createClient();
  const { data: version } = await supabase
    .from("document_versions")
    .select("id, document_id, storage_path, file_name, scan_status")
    .eq("id", versionId)
    .maybeSingle();
  if (!version) return new NextResponse("Not found", { status: 404 });
  if (BLOCKED.has(version.scan_status))
    return new NextResponse("Download blocked by malware scan status", { status: 423 });

  const { data: signed, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(version.storage_path, 60, { download: version.file_name });
  if (error || !signed) return new NextResponse("Unavailable", { status: 503 });

  await auditDownload({
    officeId: session.profile.office_id,
    actorId: session.userId,
    versionId: version.id,
    fileName: version.file_name,
  }).catch(() => undefined);

  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
