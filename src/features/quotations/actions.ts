"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { quotationSchema } from "@/lib/validation/portal";

export async function createQuotationAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = quotationSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.from("quotations").insert({
    order_id: v.orderId,
    amount: v.amount,
    deposit_amount: v.depositAmount,
    valid_until: v.validUntil,
    notes: v.notes,
  });
  if (error) return dbFail(error);
  revalidatePath(`/admin/orders/${v.orderId}`);
  return ok();
}

export async function sendQuotationAction(quotationId: string, orderId: string): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(quotationId).success) return fail("invalid");
  const { error } = await auth.supabase.rpc("send_quotation", { p_quotation_id: quotationId });
  if (error) return error.code === "P0002" ? fail("invalid") : dbFail(error);
  revalidatePath(`/admin/orders/${orderId}`);
  return ok();
}
