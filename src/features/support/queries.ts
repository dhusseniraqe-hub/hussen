import "server-only";
import { cache } from "react";
import type { ContactChannels } from "@/lib/contact";
import { createClient } from "@/lib/supabase/server";

export type SupportMessage = {
  id: string;
  sender_id: string | null;
  sender_name: string;
  from_staff: boolean;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type SupportThread = { conversationId: string | null; status: "open" | "closed"; messages: SupportMessage[] };

const MESSAGE_COLUMNS = "id, sender_id, sender_name, from_staff, body, created_at, read_at";
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Public office contact channels (readable by visitors; RLS exposes public settings only).
 * Cached per request: the page and the floating button share one lookup.
 */
export const loadContactChannels = cache(async (): Promise<ContactChannels> => {
  let rows: { key: string; value: unknown }[] = [];
  try {
    const supabase = await createClient();
    // Shown on public pages and in every layout: never let a slow/unavailable backend
    // block rendering (postgrest-js retries GETs) — without data the buttons are hidden.
    const { data } = await supabase
      .from("settings")
      .select("key, value")
      .in("key", ["office.phone", "office.email", "office.whatsapp", "office.telegram"])
      .abortSignal(AbortSignal.timeout(2500));
    rows = data ?? [];
  } catch {
    rows = [];
  }
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    phone: str(s["office.phone"]),
    email: str(s["office.email"]),
    whatsapp: str(s["office.whatsapp"]),
    telegram: str(s["office.telegram"]),
  };
});

/** The signed-in portal user's own conversation (none until their first message). */
export async function loadMySupportThread(userId: string): Promise<SupportThread> {
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("support_conversations")
    .select("id, status")
    .eq("profile_id", userId)
    .maybeSingle();
  if (!conv) return { conversationId: null, status: "open", messages: [] };
  const { data } = await supabase
    .from("support_messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", conv.id)
    .order("created_at", { ascending: true })
    .limit(500);
  return { conversationId: conv.id, status: conv.status as "open" | "closed", messages: data ?? [] };
}

export async function supportUnreadCount(): Promise<number> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("support_unread_count").abortSignal(AbortSignal.timeout(2500));
    return typeof data === "number" ? data : 0;
  } catch {
    return 0;
  }
}

export type InboxRow = {
  id: string;
  status: "open" | "closed";
  last_message_at: string;
  last_message_preview: string;
  last_from_staff: boolean;
  customer: { id: string; full_name: string; email: string | null } | null;
  unread: number;
};

/** Support staff inbox (RLS: support.manage, own office). */
export async function loadSupportInbox(filter: "all" | "open" | "closed"): Promise<InboxRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("support_conversations")
    .select("id, status, last_message_at, last_message_preview, last_from_staff, profile_id")
    .order("last_message_at", { ascending: false })
    .limit(200);
  if (filter !== "all") q = q.eq("status", filter);
  const { data: convs } = await q;
  if (!convs?.length) return [];
  const ids = convs.map((c) => c.id);
  const [{ data: people }, { data: unread }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email")
      .in(
        "id",
        convs.map((c) => c.profile_id),
      ),
    supabase
      .from("support_messages")
      .select("conversation_id")
      .in("conversation_id", ids)
      .is("read_at", null)
      .eq("from_staff", false),
  ]);
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const counts = new Map<string, number>();
  for (const m of unread ?? []) counts.set(m.conversation_id, (counts.get(m.conversation_id) ?? 0) + 1);
  return convs.map((c) => ({
    id: c.id,
    status: c.status as "open" | "closed",
    last_message_at: c.last_message_at,
    last_message_preview: c.last_message_preview,
    last_from_staff: c.last_from_staff,
    customer: byId.get(c.profile_id) ?? null,
    unread: counts.get(c.id) ?? 0,
  }));
}

export async function loadSupportConversation(id: string) {
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("support_conversations")
    .select("id, status, profile_id, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!conv) return null;
  const [{ data: messages }, { data: customer }] = await Promise.all([
    supabase
      .from("support_messages")
      .select(MESSAGE_COLUMNS)
      .eq("conversation_id", id)
      .order("created_at", { ascending: true })
      .limit(1000),
    supabase.from("profiles").select("id, full_name, email, phone").eq("id", conv.profile_id).maybeSingle(),
  ]);
  return {
    conversationId: conv.id,
    status: conv.status as "open" | "closed",
    createdAt: conv.created_at,
    messages: messages ?? [],
    customer,
  };
}
