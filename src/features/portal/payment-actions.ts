"use server";

import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, isAuthorized } from "@/lib/auth/guard";
import {
  createSandboxPayment,
  processSandboxWebhook,
  sandboxGatewayEnabled,
  signSandboxEvent,
} from "@/lib/integrations/payments/sandbox";

const startSchema = z.object({ orderId: z.uuid(), amount: z.number().positive() });

/** Start a TEST-MODE checkout for the student's own order. */
export async function startSandboxCheckoutAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  if (!sandboxGatewayEnabled()) return fail("forbidden");
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  // Ownership + amount checked with the student's own RLS-scoped view of the order.
  const { data: order } = await auth.supabase
    .from("orders")
    .select("id, office_id, customer_id, status, remaining, amount_paid, deposit_required")
    .eq("id", parsed.data.orderId)
    .maybeSingle();
  if (!order || ["new", "quotation", "cancelled"].includes(order.status)) return fail("forbidden");
  const { data: pending } = await auth.supabase
    .from("payments")
    .select("amount")
    .eq("order_id", order.id)
    .eq("status", "pending");
  const available = Number(order.remaining) - (pending ?? []).reduce((s, p) => s + Number(p.amount), 0);
  if (parsed.data.amount > available) return fail("exceeds");

  const reference = await createSandboxPayment({
    officeId: order.office_id,
    orderId: order.id,
    customerId: order.customer_id,
    payerId: auth.session.userId,
    amount: parsed.data.amount,
    purpose: Number(order.amount_paid) < Number(order.deposit_required) ? "deposit" : "installment",
  });
  return ok({ redirectTo: `/portal/payments/sandbox?ref=${encodeURIComponent(reference)}&order=${order.id}` });
}

const completeSchema = z.object({
  reference: z.string().regex(/^SBX-[0-9a-f-]{36}$/),
  outcome: z.enum(["confirmed", "failed"]),
});

/** The sandbox "gateway" approves/declines and calls our webhook with a signed event. */
export async function completeSandboxCheckoutAction(input: unknown): Promise<ActionResult> {
  if (!sandboxGatewayEnabled()) return fail("forbidden");
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  // Only the payer's own pending sandbox payment can be completed.
  const { data: mine } = await auth.supabase
    .from("payments")
    .select("id")
    .eq("provider", "sandbox")
    .eq("provider_reference", parsed.data.reference)
    .eq("payer_profile_id", auth.session.userId)
    .maybeSingle();
  if (!mine) return fail("forbidden");
  const { body, signature } = signSandboxEvent(parsed.data.reference, parsed.data.outcome);
  const status = await processSandboxWebhook(body, signature);
  return status === 200 ? ok() : fail("generic");
}
