import { NextResponse, type NextRequest } from "next/server";
import { processSandboxWebhook } from "@/lib/integrations/payments/sandbox";

/**
 * Payment provider webhooks. Each provider verifies its own signature over the RAW
 * body; nothing here trusts redirects or client input. Only the sandbox provider is
 * implemented until real gateway credentials are supplied.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const raw = await request.text();
  if (raw.length > 64 * 1024) return new NextResponse(null, { status: 413 });
  if (provider === "sandbox") {
    const status = await processSandboxWebhook(raw, request.headers.get("x-bahith-signature"));
    return new NextResponse(null, { status });
  }
  return new NextResponse(null, { status: 404 });
}
