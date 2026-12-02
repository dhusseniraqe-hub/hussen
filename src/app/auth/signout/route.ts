import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/security/origin";

/** POST: user-initiated sign out (same-origin only). */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}

/**
 * GET: only used by the server to evict a *deactivated* account. It verifies the
 * deactivation itself, so a cross-site GET cannot log out an active user.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user && request.nextUrl.searchParams.get("reason") === "inactive") {
    const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", data.user.id).maybeSingle();
    if (profile && !profile.is_active) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login?error=inactive", request.url));
    }
    return NextResponse.redirect(new URL("/auth/continue", request.url));
  }
  return NextResponse.redirect(new URL(data.user ? "/auth/continue" : "/login", request.url));
}
