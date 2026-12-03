"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { messageSchema } from "@/lib/validation/portal";

/** Order chat (staff and students). RLS decides who may post to which order; internal notes are staff-only. */
export async function sendMessageAction(input: unknown): Promise<ActionResult<{ id: string; created_at: string }>> {
  const auth = await authorize(["portal.access", "orders.read_all", "orders.read_assigned"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const v = parsed.data;
  if (v.internal && !auth.session.isStaff) return fail("forbidden");
  const { data, error } = await auth.supabase
    .from("messages")
    .insert({ order_id: v.orderId, body: v.body, is_internal: v.internal })
    .select("id, created_at")
    .single();
  if (error || !data) return dbFail(error);
  revalidatePath(`/admin/orders/${v.orderId}`);
  revalidatePath(`/portal/orders/${v.orderId}`);
  return ok(data);
}

export async function markMessagesReadAction(orderId: string): Promise<ActionResult> {
  const auth = await authorize(["portal.access", "orders.read_all", "orders.read_assigned"]);
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(orderId).success) return fail("invalid");
  const { error } = await auth.supabase.rpc("mark_order_messages_read", { p_order_id: orderId });
  if (error) return dbFail(error);
  return ok();
}
