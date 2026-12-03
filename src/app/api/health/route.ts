import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/**
 * Liveness + database reachability for uptime monitors. Uses only the public
 * anon key against the public service catalog; reveals no data or versions.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let database: "ok" | "error" | "unconfigured" = "unconfigured";
  if (url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } });
      const { error } = await supabase
        .from("services")
        .select("id", { head: true, count: "exact" })
        .abortSignal(AbortSignal.timeout(3000));
      database = error ? "error" : "ok";
    } catch {
      database = "error";
    }
  }
  const ok = database === "ok";
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", database, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
