"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { createSandboxPayment, sandboxGatewayEnabled } from "@/lib/integrations/payments/sandbox";
import { fieldErrors } from "@/lib/validation/auth";

const period = z.enum(["monthly", "yearly"]);

function revalidate() {
  revalidatePath("/portal/plans");
  revalidatePath("/portal/invoices");
  revalidatePath("/admin/subscriptions");
}

// ------------------------------------------------------------------ portal
export async function choosePlanAction(raw: unknown): Promise<ActionResult<{ kind: "activated" | "invoice" }>> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.object({ planId: z.uuid(), period }).safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase.rpc("portal_choose_plan", {
    p_plan_id: parsed.data.planId,
    p_period: parsed.data.period,
  });
  if (error) return error.code === "23514" ? fail("pendingPayment") : dbFail(error);
  revalidate();
  return ok({ kind: (data as { kind: "activated" | "invoice" }).kind });
}

const paySchema = z.object({
  invoiceId: z.uuid(),
  method: z.enum(["bank_transfer", "zaincash", "qi_card", "vee_pay"]),
  reference: z.string().trim().max(120),
  documentId: z.uuid().nullable(),
  idempotencyKey: z.string().min(8).max(200),
});

/** Transfer receipt for the student's own subscription invoice; staff confirm it in Payments. */
export async function submitSubscriptionPaymentAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = paySchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const v = parsed.data;
  if (!v.reference && !v.documentId) return fail("validation");
  const { error } = await auth.supabase.rpc("portal_submit_subscription_payment", {
    p_invoice_id: v.invoiceId,
    p_method: v.method,
    p_reference: v.reference,
    // null is sent as JSON null (the RPC accepts a receipt-less payment with a reference)
    p_document_id: v.documentId as string,
    p_idempotency_key: v.idempotencyKey,
  });
  if (error) {
    if (error.code === "23505") return fail("duplicate");
    if (error.code === "23514") return fail("pendingPayment");
    return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  }
  revalidate();
  return ok();
}

export async function cancelSubscriptionAction(): Promise<ActionResult> {
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const { error } = await auth.supabase.rpc("portal_cancel_subscription");
  if (error) return dbFail(error);
  revalidate();
  return ok();
}

/** TEST-MODE online checkout for a subscription invoice (never available in production). */
export async function startSubscriptionSandboxAction(raw: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  if (!sandboxGatewayEnabled()) return fail("forbidden");
  const auth = await authorize("portal.access");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.object({ invoiceId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const { data: inv } = await auth.supabase
    .from("invoices")
    .select("id, office_id, profile_id, balance, status, subscription_plan_id")
    .eq("id", parsed.data.invoiceId)
    .maybeSingle();
  if (
    !inv ||
    inv.profile_id !== auth.session.userId ||
    !inv.subscription_plan_id ||
    !["issued", "partially_paid"].includes(inv.status)
  ) {
    return fail("forbidden");
  }
  const { data: pending } = await auth.supabase
    .from("payments")
    .select("amount")
    .eq("invoice_id", inv.id)
    .eq("status", "pending");
  const amount = Number(inv.balance) - (pending ?? []).reduce((s, p) => s + Number(p.amount), 0);
  if (amount <= 0) return fail("pendingPayment");
  const reference = await createSandboxPayment({
    officeId: inv.office_id,
    invoiceId: inv.id,
    payerId: auth.session.userId,
    amount,
    purpose: "subscription",
  });
  return ok({ redirectTo: `/portal/payments/sandbox?ref=${encodeURIComponent(reference)}&invoice=${inv.id}` });
}

// ------------------------------------------------------------------ admin
const int = (max: number) => z.coerce.number().int().min(0).max(max);
const planSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{2,40}$/),
  name_ar: z.string().trim().min(2).max(80),
  name_en: z.string().trim().min(2).max(80),
  description_ar: z.string().trim().max(500),
  description_en: z.string().trim().max(500),
  price_monthly: z.coerce.number().min(0).max(100_000_000),
  price_yearly: z.coerce.number().min(0).max(1_000_000_000),
  ai_requests_monthly: int(1_000_000),
  search_requests_daily: int(1_000_000),
  storage_mb: int(1_000_000),
  max_projects: int(10_000),
  sort_order: int(1000),
  is_active: z.boolean(),
});
export type PlanInput = z.input<typeof planSchema>;

export async function savePlanAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("subscriptions.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const { id, description_ar, description_en, ...rest } = parsed.data;
  const row = { ...rest, description_ar: description_ar || null, description_en: description_en || null };
  const { error } = id
    ? await auth.supabase.from("subscription_plans").update(row).eq("id", id)
    : await auth.supabase.from("subscription_plans").insert(row);
  if (error) return error.code === "23505" ? fail("duplicate") : dbFail(error);
  revalidate();
  revalidatePath("/");
  return ok();
}

export async function grantSubscriptionAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("subscriptions.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = z
    .object({ profileId: z.uuid(), planId: z.uuid(), period, periods: z.coerce.number().int().min(1).max(24) })
    .safeParse(raw);
  if (!parsed.success) return fail("validation");
  const v = parsed.data;
  const { error } = await auth.supabase.rpc("admin_grant_subscription", {
    p_profile_id: v.profileId,
    p_plan_id: v.planId,
    p_period: v.period,
    p_periods: v.periods,
  });
  if (error) return error.code === "P0002" ? fail("notFound") : dbFail(error);
  revalidate();
  return ok();
}

export async function endSubscriptionAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("subscriptions.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.object({ subscriptionId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const { error } = await auth.supabase
    .from("subscriptions")
    .update({ status: "cancelled", cancel_at_period_end: false })
    .eq("id", parsed.data.subscriptionId);
  if (error) return dbFail(error);
  revalidate();
  return ok();
}

export async function expireSubscriptionsAction(): Promise<ActionResult<{ count: number }>> {
  const auth = await authorize("subscriptions.manage");
  if (!isAuthorized(auth)) return auth;
  const { data, error } = await auth.supabase.rpc("expire_subscriptions");
  if (error) return dbFail(error);
  revalidate();
  return ok({ count: Number(data ?? 0) });
}

/** Look up portal users to grant a plan to (RLS limits results to what the caller may read). */
export async function findPortalUsersAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; full_name: string; email: string | null }[]>> {
  const auth = await authorize("subscriptions.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.string().trim().min(3).max(100).safeParse(raw);
  if (!parsed.success) return ok([]);
  const term = parsed.data.replace(/[,()*%\\:"']/g, " ").trim();
  const { data, error } = await auth.supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("account_type", ["student", "researcher"])
    .or(`email.ilike.%${term}%,full_name.ilike.%${term}%`)
    .limit(10);
  if (error) return dbFail(error);
  return ok((data ?? []).map((p) => ({ id: p.id, full_name: p.full_name, email: p.email ?? null })));
}
