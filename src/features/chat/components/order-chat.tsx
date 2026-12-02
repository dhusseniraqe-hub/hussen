"use client";

import { Lock, Radio, Send } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { markMessagesReadAction, sendMessageAction } from "../actions";

export type ChatMessage = {
  id: string;
  sender_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
  read_at: string | null;
};

/**
 * Order chat. Messages stream in via Supabase Realtime; Realtime applies the
 * messages RLS policy per subscriber, so students never receive internal notes.
 */
export function OrderChat({
  orderId,
  currentUserId,
  initial,
  names,
  staffIds,
  isStaff,
}: {
  orderId: string;
  currentUserId: string;
  initial: ChatMessage[];
  names: Record<string, string>;
  staffIds: string[];
  isStaff: boolean;
}) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);
  const staff = new Set(staffIds);

  useEffect(() => {
    void markMessagesReadAction(orderId);
    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    try {
      supabase = createClient();
      channel = supabase
        .channel(`order-chat:${orderId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `order_id=eq.${orderId}` },
          (payload) => {
            const m = payload.new as ChatMessage;
            setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
            if (m.sender_id !== currentUserId) void markMessagesReadAction(orderId);
          },
        )
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
    } catch {
      /* without realtime the list refreshes after each send */
    }
    return () => {
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [orderId, currentUserId]);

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
    startTransition(async () => {
      const res = await sendMessageAction({ orderId, body: text, internal: isStaff && internal });
      if (!res.ok || !res.data) return setError(t.chat.sendFailed);
      const created = res.data;
      setMessages((prev) =>
        prev.some((x) => x.id === created.id)
          ? prev
          : [
              ...prev,
              {
                id: created.id,
                sender_id: currentUserId,
                body: text,
                is_internal: isStaff && internal,
                created_at: created.created_at,
                read_at: null,
              },
            ],
      );
      setBody("");
    });
  };

  const nameOf = (id: string) =>
    id === currentUserId
      ? t.chat.you
      : staff.has(id) && !isStaff
        ? names[id]
          ? `${names[id]} · ${t.chat.team}`
          : t.chat.team
        : (names[id] ?? "—");

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-end">
        {live && (
          <Badge variant="secondary" className="gap-1">
            <Radio className="size-3" aria-hidden /> {t.chat.live}
          </Badge>
        )}
      </div>
      <div
        className="grid max-h-[28rem] gap-3 overflow-y-auto rounded-lg border bg-muted/30 p-3"
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={t.chat.title}
      >
        {messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t.chat.empty}</p>}
        {messages.map((m) => {
          const mine = m.sender_id === currentUserId;
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs",
                  mine ? "bg-secondary text-secondary-foreground" : "bg-card",
                  m.is_internal && "border border-dashed border-accent bg-accent/10 text-foreground",
                )}
              >
                <p className="mb-0.5 flex items-center gap-2 text-[11px] opacity-80">
                  <span className="font-medium">{nameOf(m.sender_id)}</span>
                  {m.is_internal && (
                    <span className="inline-flex items-center gap-1">
                      <Lock className="size-3" aria-hidden /> {t.chat.internalBadge}
                    </span>
                  )}
                </p>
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
        <Label htmlFor={`chat-${orderId}`} className="sr-only">
          {t.chat.placeholder}
        </Label>
        <Textarea
          id={`chat-${orderId}`}
          rows={2}
          maxLength={5000}
          value={body}
          placeholder={t.chat.placeholder}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(e);
          }}
        />
        <FormError message={error} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isStaff ? (
            <Label className="font-normal">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={internal}
                onChange={(e) => setInternal(e.target.checked)}
              />
              {t.chat.internal}
            </Label>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={pending || !body.trim()}>
            <Send className="rtl:-scale-x-100" /> {t.chat.send}
          </Button>
        </div>
      </form>
    </div>
  );
}
