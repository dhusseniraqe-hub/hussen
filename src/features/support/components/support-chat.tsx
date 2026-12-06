"use client";

import { Radio, Send } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { subscribeAsUser } from "@/lib/supabase/realtime";
import { cn } from "@/lib/utils";
import { markSupportReadAction, sendSupportMessageAction } from "../actions";
import type { SupportMessage } from "../queries";

/**
 * Support chat between a customer and the office team. New messages stream in
 * through Supabase Realtime, which applies the support_messages RLS policy per
 * subscriber. A customer's conversation is created by their first message.
 */
export function SupportChat({
  conversationId: initialConversationId,
  currentUserId,
  initial,
  viewer,
  compact = false,
  autoMarkRead = true,
  channelSuffix = "",
  onConversation,
}: {
  conversationId: string | null;
  currentUserId: string;
  initial: SupportMessage[];
  viewer: "customer" | "staff";
  compact?: boolean;
  /**
   * false: a popup that opened by itself — messages are marked read only once the
   * person interacts with the chat (pointer, keyboard focus or sending), so an
   * unattended screen never hides a waiting conversation.
   */
  autoMarkRead?: boolean;
  /** Distinguishes Realtime channels when the same conversation is open twice (page + popup). */
  channelSuffix?: string;
  onConversation?: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const s = t.support;
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [messages, setMessages] = useState<SupportMessage[]>(initial);
  const [body, setBody] = useState("");
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);
  const inputId = `support-${viewer}-${conversationId ?? "new"}${channelSuffix}`;
  const engaged = useRef(autoMarkRead);
  const engage = () => {
    if (engaged.current) return;
    engaged.current = true;
    if (conversationId) void markSupportReadAction(conversationId);
  };

  useEffect(() => {
    if (!conversationId) return;
    if (engaged.current) void markSupportReadAction(conversationId);
    return subscribeAsUser(
      (supabase) =>
        supabase.channel(`support-chat:${conversationId}${channelSuffix}`).on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "support_messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => {
            const m = payload.new as SupportMessage;
            setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
            if (m.sender_id !== currentUserId && engaged.current) void markSupportReadAction(conversationId);
          },
        ),
      (status) => setLive(status === "SUBSCRIBED"),
    );
  }, [conversationId, currentUserId, channelSuffix]);

  useEffect(() => {
    // Scroll only the message log (never the page) to the newest message.
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setError(null);
    setBody("");
    engaged.current = true;
    startTransition(async () => {
      const res = await sendSupportMessageAction({ conversationId, body: text });
      if (!res.ok || !res.data) {
        setBody((current) => current || text);
        return setError(!res.ok && res.error === "rateLimited" ? s.tooMany : s.sendFailed);
      }
      const sent = res.data;
      if (!conversationId) {
        setConversationId(sent.conversation_id);
        onConversation?.(sent.conversation_id);
      }
      setMessages((prev) =>
        prev.some((x) => x.id === sent.id)
          ? prev
          : [
              ...prev,
              {
                id: sent.id,
                sender_id: currentUserId,
                sender_name: "",
                from_staff: viewer === "staff",
                body: text,
                created_at: sent.created_at,
                read_at: null,
              },
            ],
      );
    });
  };

  const nameOf = (m: SupportMessage) => {
    if (m.sender_id === currentUserId) return s.you;
    if (m.from_staff)
      return viewer === "customer"
        ? m.sender_name
          ? `${m.sender_name} · ${s.team}`
          : s.team
        : m.sender_name || s.team;
    return m.sender_name || "—";
  };

  return (
    <div className="grid min-h-0 gap-3" onPointerDown={engage} onFocusCapture={engage}>
      {live && (
        <div className="flex justify-end">
          <Badge variant="secondary" className="gap-1">
            <Radio className="size-3" aria-hidden /> {s.live}
          </Badge>
        </div>
      )}
      <div
        className={cn(
          "grid content-start gap-3 overflow-y-auto rounded-lg border bg-muted/30 p-3",
          compact ? "h-72 max-h-[45dvh]" : "max-h-[32rem] min-h-64",
        )}
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={s.title}
      >
        {messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{s.empty}</p>}
        {messages.map((m) => {
          const mine = m.sender_id === currentUserId;
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs",
                  mine ? "bg-secondary text-secondary-foreground" : "bg-card",
                )}
              >
                <p className="mb-0.5 text-[11px] font-medium opacity-80">{nameOf(m)}</p>
                <p className="break-words whitespace-pre-line" dir="auto">
                  {m.body}
                </p>
                <p className="mt-1 text-[10px] opacity-70">{formatDate(m.created_at, locale, true)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="grid gap-2">
        <Label htmlFor={inputId} className="sr-only">
          {s.placeholder}
        </Label>
        <div className="flex items-end gap-2">
          <Textarea
            id={inputId}
            rows={compact ? 1 : 2}
            maxLength={5000}
            value={body}
            placeholder={s.placeholder}
            className="min-h-10 flex-1 resize-none"
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter adds a new line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
            }}
          />
          <Button type="submit" disabled={pending || !body.trim()} aria-label={s.send}>
            <Send className="rtl:-scale-x-100" /> {!compact && s.send}
          </Button>
        </div>
        <FormError message={error} />
      </form>
    </div>
  );
}
