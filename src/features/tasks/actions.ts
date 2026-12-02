"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { taskRatingSchema, taskSchema, taskStatusSchema } from "@/lib/validation/operations";

function revalidateTasks(orderId?: string | null) {
  revalidatePath("/admin/tasks");
  if (orderId) revalidatePath(`/admin/orders/${orderId}`);
}

export async function createTaskAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("tasks.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.from("tasks").insert({
    title: v.title,
    description: v.description,
    assigned_to: v.assignedTo,
    order_id: v.orderId,
    due_at: v.dueAt,
    priority: v.priority,
  });
  if (error) return dbFail(error);
  revalidateTasks(v.orderId);
  return ok();
}

/** Assignees (any staff) may move their own tasks; RLS + trigger restrict the rest. */
export async function updateTaskStatusAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize(["tasks.manage", "dashboard.view"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = taskStatusSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("tasks")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.taskId)
    .select("order_id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateTasks(data[0]?.order_id);
  return ok();
}

export async function rateTaskAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("tasks.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = taskRatingSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("tasks")
    .update({ rating: parsed.data.rating })
    .eq("id", parsed.data.taskId)
    .select("order_id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateTasks(data[0]?.order_id);
  return ok();
}

export async function deleteTaskAction(taskId: string): Promise<ActionResult> {
  const auth = await authorize("tasks.manage");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(taskId).success) return fail("invalid");
  const { data, error } = await auth.supabase.from("tasks").delete().eq("id", taskId).select("order_id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidateTasks(data[0]?.order_id);
  return ok();
}
