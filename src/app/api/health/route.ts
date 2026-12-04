import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { normalizeSupabaseUrl } from "@/config/env";

export const dynamic = "force-dynamic";

/**
 * Liveness + database reachability for uptime monitors. Uses only the public
 * anon key against the public service catalog; reveals no data or versions.
 * When the check fails, `reason` gives a short, non-sensitive code (HTTP status,
 * PostgREST/Postgres error code, "timeout" or "network") to help diagnose
 * misconfiguration such as a wrong project URL or key.
 */
export async function GET() {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let database: "ok" | "error" | "unconfigured" = "unconfigured";
  let reason: string | undefined;
  if (url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } });
      const { error, status } = await supabase
        .from("services")
        .select("id", { head: true, count: "exact" })
        .abortSignal(AbortSignal.timeout(3000));
      database = error ? "error" : "ok";
      if (error) reason = diagnose(status, error);
    } catch (e) {
      database = "error";
      reason = (e as Error)?.name === "TimeoutError" ? "timeout" : "network";
    }
  }
  const ok = database === "ok";
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", database, ...(reason ? { reason } : {}), time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

function diagnose(status: number, error: { code?: string; message?: string; details?: string }): string {
  const code = typeof error.code === "string" && /^[A-Z0-9]{1,10}$/.test(error.code) ? error.code : "";
  if (code) return status ? `http_${status}:${code}` : code;
  if (status) return `http_${status}`;
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return "dns"; // usually a mistyped project URL
  if (/ECONNREFUSED/.test(text)) return "refused";
  return /abort|timeout/i.test(text) ? "timeout" : "network";
}
