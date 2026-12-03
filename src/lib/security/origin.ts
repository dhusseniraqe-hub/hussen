import type { NextRequest } from "next/server";

/** CSRF defence for route handlers that mutate state: require a same-origin Origin header. */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.nextUrl.host;
  } catch {
    return false;
  }
}
