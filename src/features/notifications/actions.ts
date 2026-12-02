"use server";

import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  link: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

export async function listNotificationsAction(
  limit = 15,
): Promise<ActionResult<{ items: NotificationItem[]; unread: number }>> {
  const session = await getSession();
  if (!session) return fail("forbidden");
  const supabase = await createClient();
  const [items, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, title, link, data, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 50)),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return ok({ items: (items.data ?? []) as NotificationItem[], unread: unread.count ?? 0 });
}

export async function markNotificationReadAction(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const session = await getSession();
  if (!session) return fail("forbidden");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  return ok();
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return fail("forbidden");
  const supabase = await createClient();
  await supabase.rpc("mark_all_notifications_read");
  return ok();
}
