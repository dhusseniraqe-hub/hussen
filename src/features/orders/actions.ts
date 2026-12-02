"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import {
  orderAssignSchema,
  orderItemSchema,
  orderProgressSchema,
  orderSchema,
  orderStatusSchema,
  type OrderOutput,
} from "@/lib/validation/operations";

function revalidateOrder(id: string) {
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin");
}

function toRow(v: OrderOutput) {
  return {
    customer_id: v.customerId,
    service_id: v.serviceId,
    title: v.title,
    details: v.details,
    academic_level: v.academicLevel,
    pages: v.pages,
    language: v.language,
    order_date: v.orderDate,
    due_date: v.dueDate,
    priority: v.priority,
    price: v.price,
    discount: v.discount,
    deposit_required: v.depositRequired,
  };
}

export async function saveOrderAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));

  // Assignment is only sent when the user may assign (the DB enforces this too).
  const canAssign = auth.session.can("orders.assign");
  const row = { ...toRow(parsed.data), ...(canAssign ? { assigned_to: parsed.data.assignedTo } : {}) };

  const { data, error } = id
    ? await auth.supabase.from("orders").update(row).eq("id", id).select("id").single()
    : await auth.supabase.from("orders").insert(row).select("id").single();
  if (error || !data) return dbFail(error);
  revalidateOrder(data.id);
  return ok({ id: data.id });
}

export async function changeOrderStatusAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize(["orders.write", "orders.read_assigned"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = orderStatusSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.rpc("change_order_status", {
    p_order_id: v.orderId,
    p_status: v.status,
    ...(v.note ? { p_note: v.note } : {}),
    ...(v.cancelReason ? { p_cancel_reason: v.cancelReason } : {}),
  });
  if (error) return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  revalidateOrder(v.orderId);
  return ok();
}

export async function updateOrderProgressAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize(["orders.write", "orders.read_assigned"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = orderProgressSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("orders")
    .update({ progress: parsed.data.progress })
    .eq("id", parsed.data.orderId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateOrder(parsed.data.orderId);
  return ok();
}

export async function assignOrderAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("orders.assign");
  if (!isAuthorized(auth)) return auth;
  const parsed = orderAssignSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("orders")
    .update({ assigned_to: parsed.data.assignedTo })
    .eq("id", parsed.data.orderId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateOrder(parsed.data.orderId);
  return ok();
}

export async function setOrderArchivedAction(id: string, archived: boolean): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("orders")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateOrder(id);
  return ok();
}

export async function addOrderItemAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = orderItemSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase
    .from("order_items")
    .insert({ order_id: v.orderId, description: v.description, quantity: v.quantity, unit_price: v.unitPrice });
  if (error) return dbFail(error);
  revalidateOrder(v.orderId);
  return ok();
}

export async function deleteOrderItemAction(itemId: string, orderId: string): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(itemId).success || !z.uuid().safeParse(orderId).success) return fail("invalid");
  const { error } = await auth.supabase.from("order_items").delete().eq("id", itemId).eq("order_id", orderId);
  if (error) return dbFail(error);
  revalidateOrder(orderId);
  return ok();
}

export async function syncOrderPriceAction(orderId: string): Promise<ActionResult> {
  const auth = await authorize("orders.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(orderId).success) return fail("invalid");
  const { error } = await auth.supabase.rpc("sync_order_price_from_items", { p_order_id: orderId });
  if (error) return error.code === "P0002" ? fail("forbidden") : dbFail(error);
  revalidateOrder(orderId);
  return ok();
}
