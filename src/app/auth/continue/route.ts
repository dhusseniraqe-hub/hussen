import { NextResponse, type NextRequest } from "next/server";
import { getSession, homeFor } from "@/lib/auth/session";

/** Sends a signed-in user to the right home (admin vs portal). */
export async function GET(request: NextRequest) {
  const session = await getSession();
  const target = !session ? "/login" : !session.profile.is_active ? "/auth/signout?reason=inactive" : homeFor(session);
  return NextResponse.redirect(new URL(target, request.url));
}
