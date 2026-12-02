"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { calendarEventSchema } from "@/lib/validation/finance";

/** datetime-local values are Baghdad wall-clock time (UTC+3, no DST). */
const toBaghdadIso = (local: string, allDay: boolean) =>
  new Date(`${allDay ? local.slice(0, 10) + "T00:00" : local.slice(0, 16)}:00+03:00`).toISOString();

export async function createEventAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("calendar.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = calendarEventSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const { error } = await auth.supabase.from("calendar_events").insert({
    title: v.title,
    type: v.type,
    starts_at: toBaghdadIso(v.startsAt, v.allDay),
    ends_at: v.endsAt ? toBaghdadIso(v.endsAt, v.allDay) : null,
    all_day: v.allDay,
    description: v.description,
    order_id: v.orderId,
    assigned_to: v.assignedTo,
  });
  if (error) return dbFail(error);
  revalidatePath("/admin/calendar");
  return ok();
}

export async function deleteEventAction(id: string): Promise<ActionResult> {
  const auth = await authorize("calendar.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase.from("calendar_events").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/admin/calendar");
  return ok();
}
