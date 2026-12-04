import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { normalizeSupabaseUrl } from "@/config/env";

const PROTECTED_PREFIXES = ["/admin", "/portal", "/auth/mfa"];
const GUEST_ONLY = ["/login", "/register", "/forgot-password"];

/**
 * Refreshes the Supabase session cookie on every request and performs the
 * coarse "signed in?" redirect. Fine-grained authorization (roles, permissions,
 * MFA) happens in server layouts/actions and in Postgres RLS.
 */
export async function updateSession(request: NextRequest, requestHeaders: Headers = request.headers) {
  const forward = () => {
    // Cookies refreshed below are written to `request.cookies`; copy them into the forwarded headers.
    const headers = new Headers(requestHeaders);
    headers.set("cookie", request.cookies.toString());
    return NextResponse.next({ request: { headers } });
  };
  let response = forward();

  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));

  let userId: string | null = null;

  if (url && key) {
    const supabase = createServerClient<Database>(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = forward();
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });

    // Do not run code between createServerClient and getClaims (session refresh).
    try {
      const { data } = await supabase.auth.getClaims();
      userId = (data?.claims?.sub as string | undefined) ?? null;
    } catch {
      userId = null;
    }
  }

  if (!userId && isProtected) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }

  if (userId && GUEST_ONLY.includes(path)) {
    const home = request.nextUrl.clone();
    home.pathname = "/auth/continue";
    home.search = "";
    return NextResponse.redirect(home);
  }

  return response;
}
