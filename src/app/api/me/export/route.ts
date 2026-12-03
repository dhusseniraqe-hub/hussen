import { NextResponse } from "next/server";
import { collectPersonalData } from "@/features/profile/privacy";
import { getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Download of the signed-in user's own data (JSON). User-scoped client: RLS applies. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const rl = await rateLimit(`export:${session.userId}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } },
    );
  }
  try {
    const data = await collectPersonalData(await createClient(), session.userId);
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="bahith-my-data-${day}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[export] failed:", (e as Error).message);
    return NextResponse.json({ error: "generic" }, { status: 500 });
  }
}
