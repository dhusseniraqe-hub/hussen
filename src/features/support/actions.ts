"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { getSession } from "@/lib/auth/session";
import { supportMessageSchema, supportStatusSchema } from "@/lib/validation/support";
import {
  loadMySupportThread,
  loadSupportConversation,
  supportUnreadCount,
  type SupportMessage,
  type SupportThread,
} from "./queries";

type Sent = { id: string; conversation_id: string; created_at: string };

/**
 * Support chat message. Portal users write to their own conversation; staff with
 * support.manage answer any conversation of their office. The database function
 * decides the side (customer/team) and enforces access — the client never does.
 */
export async function sendSupportMessageAction(input: unknown): Promise<ActionResult<Sent>> {
  const auth = await authorize(["portal.access", "support.manage"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = supportMessageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { conversationId, body } = parsed.data;
  const { data, error } = await auth.supabase.rpc("support_send_message", {
    p_body: body,
    ...(conversationId ? { p_conversation_id: conversationId } : {}),
  });
  if (error?.code === "54000") return fail("rateLimited");
  if (error || !data) return dbFail(error);
  const sent = data as Sent;
  if (auth.session.isStaff) {
    revalidatePath("/admin/support");
  }
  return ok(sent);
}

export async function markSupportReadAction(conversationId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(conversationId).success) return fail("invalid");
  const auth = await authorize(["portal.access", "support.manage"]);
  if (!isAuthorized(auth)) return auth;
  const { error } = await auth.supabase.rpc("support_mark_read", { p_conversation_id: conversationId });
  if (error) return dbFail(error);
  return ok();
}

export async function setSupportStatusAction(input: unknown): Promise<ActionResult> {
  const auth = await authorize("support.manage");
  if (!isAuthorized(auth)) return auth;
  const parsed = supportStatusSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { error } = await auth.supabase.rpc("support_set_status", {
    p_conversation_id: parsed.data.conversationId,
    p_status: parsed.data.status,
  });
  if (error) return dbFail(error);
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${parsed.data.conversationId}`);
  return ok();
}

/** Lazy load for the floating chat panel (portal users only). */
export async function loadMySupportAction(): Promise<ActionResult<SupportThread & { userId: string }>> {
  const session = await getSession();
  if (!session?.can("portal.access")) return fail("forbidden");
  return ok({ ...(await loadMySupportThread(session.userId)), userId: session.userId });
}

export async function supportUnreadAction(): Promise<ActionResult<number>> {
  const session = await getSession();
  if (!session || !(session.can("portal.access") || session.can("support.manage"))) return fail("forbidden");
  return ok(await supportUnreadCount());
}

export type DockConversation = {
  conversationId: string;
  status: "open" | "closed";
  customerName: string;
  messages: SupportMessage[];
};

/** Staff popup chat: one conversation of the office (RLS: support.manage). */
export async function loadDockConversationAction(conversationId: string): Promise<ActionResult<DockConversation>> {
  const session = await getSession();
  if (!session?.can("support.manage")) return fail("forbidden");
  if (!z.uuid().safeParse(conversationId).success) return fail("invalid");
  const conv = await loadSupportConversation(conversationId);
  if (!conv) return fail("notFound");
  return ok({
    conversationId: conv.conversationId,
    status: conv.status,
    customerName: conv.customer?.full_name || conv.customer?.email || "",
    // the popup shows the recent part of the conversation
    messages: conv.messages.slice(-50),
  });
}
