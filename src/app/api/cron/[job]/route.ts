import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CRON_JOBS, cronAuthorized, isCronJob } from "@/lib/ops/cron";

export const dynamic = "force-dynamic";

/** Scheduled maintenance (see vercel.json). Service role only after the cron secret check. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  const { job } = await params;
  if (!isCronJob(job)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { data, error } = await createAdminClient().rpc(CRON_JOBS[job]);
  if (error) {
    console.error(`[cron] ${job} failed`, error.code, error.message);
    return NextResponse.json({ job, ok: false }, { status: 500 });
  }
  return NextResponse.json({ job, ok: true, affected: data ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
