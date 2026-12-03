import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyHmacSignature } from "./index";

/*
 * TEST-MODE payment gateway ("sandbox").
 *
 * Exercises the real integration path end to end — pending payment → hosted
 * checkout → HMAC-signed webhook → inbox dedupe → server-side status → ledger
 * update — without any real money. It is available ONLY when
 *   PAYMENTS_MODE=test, PAYMENTS_SANDBOX_SECRET is set, and NODE_ENV !== "production".
 * Production builds can never enable it. Real ZainCash / Qi Card / Vee Pay adapters
 * replace it once the office provides merchant credentials (owner approval required).
 */
export function sandboxGatewayEnabled(): boolean {
  return (
    process.env.PAYMENTS_MODE === "test" &&
    Boolean(process.env.PAYMENTS_SANDBOX_SECRET) &&
    process.env.NODE_ENV !== "production"
  );
}

const secret = () => process.env.PAYMENTS_SANDBOX_SECRET ?? "";

/** Create the pending ledger row for a sandbox checkout (caller has verified ownership + amount). */
export async function createSandboxPayment(opts: {
  officeId: string;
  payerId: string;
  amount: number;
  purpose: "deposit" | "installment" | "subscription";
  /** Either an order (with its customer) or a subscription invoice. */
  orderId?: string;
  customerId?: string;
  invoiceId?: string;
}): Promise<string> {
  const reference = `SBX-${randomUUID()}`;
  const admin = createAdminClient();
  const { error } = await admin.from("payments").insert({
    office_id: opts.officeId,
    order_id: opts.orderId ?? null,
    customer_id: opts.customerId ?? null,
    invoice_id: opts.invoiceId ?? null,
    payer_profile_id: opts.payerId,
    amount: opts.amount,
    method: "zaincash",
    purpose: opts.purpose,
    status: "pending",
    provider: "sandbox",
    provider_reference: reference,
    idempotency_key: reference,
    notes: "SANDBOX test payment — no real money",
    created_by: opts.payerId,
  });
  if (error) throw new Error("sandbox_payment_failed");
  return reference;
}

/** What the sandbox "gateway" would POST to our webhook. */
export function signSandboxEvent(reference: string, outcome: "confirmed" | "failed") {
  const body = JSON.stringify({ id: `evt_${randomUUID()}`, reference, status: outcome, livemode: false });
  return { body, signature: createHmac("sha256", secret()).update(body, "utf8").digest("hex") };
}

/**
 * Webhook processing shared by the HTTP route and the sandbox simulator.
 * Returns an HTTP-like status code.
 */
export async function processSandboxWebhook(rawBody: string, signature: string | null): Promise<number> {
  if (!sandboxGatewayEnabled()) return 404;
  const valid = verifyHmacSignature(rawBody, signature, secret());
  let event: { id?: string; reference?: string; status?: string };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return 400;
  }
  if (!event.id || !event.reference) return 400;

  const admin = createAdminClient();
  const { error: inboxError } = await admin
    .from("payment_webhook_events")
    .insert({ provider: "sandbox", event_id: event.id, signature_valid: valid, payload: event });
  if (inboxError?.code === "23505") return 200; // duplicate delivery: already processed
  if (!valid) return 401; // recorded for forensics, never acted upon

  // Server-side truth: the sandbox's "status API" is the signed event itself; a real
  // adapter calls the provider's status endpoint here before updating the ledger.
  const { data: payment } = await admin
    .from("payments")
    .select("id, status")
    .eq("provider", "sandbox")
    .eq("provider_reference", event.reference)
    .maybeSingle();
  if (!payment) return 404;
  if (payment.status === "pending" && (event.status === "confirmed" || event.status === "failed")) {
    const { error } = await admin.from("payments").update({ status: event.status }).eq("id", payment.id);
    if (error) return 409;
  }
  await admin
    .from("payment_webhook_events")
    .update({ processed_at: new Date().toISOString(), payment_id: payment.id })
    .eq("provider", "sandbox")
    .eq("event_id", event.id);
  return 200;
}
