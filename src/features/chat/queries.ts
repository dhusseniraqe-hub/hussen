import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage } from "./components/order-chat";

export async function loadChat(orderId: string) {
  const supabase = await createClient();
  const [messages, people] = await Promise.all([
    supabase
      .from("messages")
      .select("id, sender_id, body, is_internal, created_at, read_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .limit(500),
    supabase.rpc("order_participants", { p_order_id: orderId }),
  ]);
  const names: Record<string, string> = {};
  const staffIds: string[] = [];
  for (const p of people.data ?? []) {
    names[p.id] = p.full_name;
    if (p.is_staff) staffIds.push(p.id);
  }
  return { messages: (messages.data ?? []) as ChatMessage[], names, staffIds };
}
