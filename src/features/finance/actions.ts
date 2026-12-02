"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { createInvoiceSchema, paymentSchema, paymentTransitionSchema } from "@/lib/validation/finance";

function revalidateFinance(orderId?: string | null, invoiceId?: string | null) {
  revalidatePath("/admin/invoices");
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  if (orderId) revalidatePath(`/admin/orders/${orderId}`);
  if (invoiceId) revalidatePath(`/admin/invoices/${invoiceId}`);
}

export async function createInvoiceAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("finance.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = createInvoiceSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { data, error } = await auth.supabase.rpc("create_invoice_from_order", {
    p_order_id: v.orderId,
    ...(v.dueDate ? { p_due_date: v.dueDate } : {}),
    ...(v.notes ? { p_notes: v.notes } : {}),
  });
  if (error || !data) {
    if (error?.code === "23505") return fail("alreadyInvoiced");
    return error?.code === "P0002" ? fail("forbidden") : dbFail(error);
  }
  revalidateFinance(v.orderId, data);
  return ok({ id: data });
}

export async function voidInvoiceAction(invoiceId: string): Promise<ActionResult> {
  const auth = await authorize("finance.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(invoiceId).success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("invoices")
    .update({ status: "void" })
    .eq("id", invoiceId)
    .select("order_id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateFinance(data[0]?.order_id, invoiceId);
  return ok();
}

export async function recordPaymentAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("finance.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  if (v.confirmNow && !auth.session.can("payments.confirm")) return fail("forbidden");

  const { data: order } = await auth.supabase
    .from("orders")
    .select("id, customer_id")
    .eq("id", v.orderId)
    .maybeSingle();
  if (!order) return fail("forbidden");

  const { error } = await auth.supabase.from("payments").insert({
    order_id: order.id,
    customer_id: order.customer_id,
    amount: v.amount,
    method: v.method,
    purpose: v.purpose,
    status: v.confirmNow ? "confirmed" : "pending",
    provider: v.method,
    // A receipt/transfer reference can only be recorded once per method (DB unique index).
    provider_reference: v.reference,
    paid_at: v.paidAt ? new Date(`${v.paidAt}T12:00:00+03:00`).toISOString() : null,
    notes: v.notes,
    idempotency_key: v.idempotencyKey,
  });
  if (error) {
    if (error.code === "23505") return fail("duplicate");
    if (error.code === "23514") return fail("exceeds");
    return dbFail(error);
  }
  revalidateFinance(order.id);
  return ok();
}

export async function transitionPaymentAction(input: unknown): Promise<ActionResult> {
  const parsed = paymentTransitionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const needsConfirm = parsed.data.to === "confirmed" || parsed.data.to === "refunded";
  const auth = await authorize(needsConfirm ? "payments.confirm" : "finance.write");
  if (!isAuthorized(auth)) return auth;

  const { data, error } = await auth.supabase
    .from("payments")
    .update({ status: parsed.data.to })
    .eq("id", parsed.data.paymentId)
    .select("order_id, invoice_id");
  if (error) return error.code === "23514" && parsed.data.to === "confirmed" ? fail("exceeds") : dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateFinance(data[0]?.order_id, data[0]?.invoice_id);
  return ok();
}
