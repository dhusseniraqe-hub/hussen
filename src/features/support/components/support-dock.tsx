"use client";

import { BellOff, BellRing, ExternalLink, Loader2, MessagesSquare, Minus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { subscribeAsUser } from "@/lib/supabase/realtime";
import { cn } from "@/lib/utils";
import { type DockConversation, loadDockConversationAction } from "../actions";
import { POPUP_EVENT, readPopupMuted, writePopupMuted } from "../popup-preference";
import { SupportChat } from "./support-chat";

type Incoming = { conversation_id: string; from_staff: boolean; sender_name: string; body: string };

/**
 * Staff popup chat. When a customer writes, the conversation pops up in the corner
 * so it can be answered without leaving the current screen.
 *  - never steals keyboard focus (announced politely to screen readers instead)
 *  - does not mark anything read until the staff member interacts with it
 *  - stays quiet on the page of that same conversation, and can be muted per browser
 *    (the header badge and notifications keep working)
 *  - a message in another conversation while one is open does not replace it; it is
 *    offered as a "switch" button
 */
export function SupportDock({ userId }: { userId: string }) {
  const { t } = useI18n();
  const s = t.support;
  const d = s.dock;
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [state, setState] = useState<"closed" | "open" | "minimized">("closed");
  const stateRef = useRef(state);
  const [conv, setConv] = useState<DockConversation | null>(null);
  const convRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [other, setOther] = useState<{ id: string; name: string } | null>(null);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    const sync = () => {
      const m = readPopupMuted();
      mutedRef.current = m;
      setMuted(m);
    };
    sync();
    // the switch on the inbox page (or another popup button) changes it
    window.addEventListener(POPUP_EVENT, sync);
    return () => window.removeEventListener(POPUP_EVENT, sync);
  }, []);

  const open = useCallback(async (conversationId: string) => {
    convRef.current = conversationId;
    setOther(null);
    setLoading(true);
    setState("open");
    const res = await loadDockConversationAction(conversationId);
    setLoading(false);
    if (res.ok && res.data && convRef.current === conversationId) setConv(res.data);
    else if (!res.ok) setState("closed");
  }, []);

  useEffect(
    () =>
      subscribeAsUser((supabase) =>
        supabase
          .channel(`support-dock:${userId}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, (payload) => {
            const m = payload.new as Incoming;
            if (m.from_staff) return;
            // The full conversation page is already showing it.
            if (pathRef.current === `/admin/support/${m.conversation_id}`) return;
            setAnnounce(fmt(d.newFrom, { name: m.sender_name || s.inbox.customer }));
            if (mutedRef.current) return;
            const current = convRef.current;
            if (stateRef.current === "open" && current && current !== m.conversation_id) {
              setOther({ id: m.conversation_id, name: m.sender_name });
              return;
            }
            if (current === m.conversation_id && stateRef.current === "open") return; // the chat streams it
            void open(m.conversation_id);
          }),
      ),
    [userId, open, d.newFrom, s.inbox.customer],
  );

  // Leaving for that conversation's full page: the page takes over.
  useEffect(() => {
    if (conv && pathname === `/admin/support/${conv.conversationId}`) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- navigation side effect
      setState("closed");
    }
  }, [pathname, conv]);

  const toggleMute = () => writePopupMuted(!muted);

  const close = () => {
    setState("closed");
    setConv(null);
    convRef.current = null;
    setOther(null);
  };

  return (
    <div className="print:hidden">
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      {state === "minimized" && conv && (
        <button
          type="button"
          onClick={() => setState("open")}
          className="fixed end-4 bottom-4 z-50 inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full bg-secondary px-4 py-2.5 text-sm font-medium text-secondary-foreground shadow-lg"
        >
          <MessagesSquare className="size-4" aria-hidden />
          <span className="truncate">{conv.customerName || s.inbox.customer}</span>
        </button>
      )}
      {state === "open" && (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="support-dock-title"
          className="fixed inset-x-2 bottom-2 z-50 grid max-h-[calc(100dvh-5rem)] gap-3 overflow-y-auto rounded-xl border bg-background p-3 shadow-xl sm:inset-x-auto sm:end-4 sm:bottom-4 sm:w-[24rem]"
        >
          <header className="flex items-start gap-2">
            <div className="grid min-w-0 flex-1">
              <h2 id="support-dock-title" className="truncate font-semibold">
                {conv?.customerName || s.inbox.customer}
              </h2>
              <p className="text-xs text-muted-foreground">{d.subtitle}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={muted ? d.unmute : d.mute}
              title={muted ? d.unmute : d.mute}
              aria-pressed={muted}
              onClick={toggleMute}
            >
              {muted ? <BellOff /> : <BellRing />}
            </Button>
            {conv && (
              <Button asChild variant="ghost" size="icon" aria-label={d.openFull} title={d.openFull}>
                <Link href={`/admin/support/${conv.conversationId}`}>
                  <ExternalLink />
                </Link>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={d.minimize}
              title={d.minimize}
              onClick={() => setState("minimized")}
            >
              <Minus />
            </Button>
            <Button variant="ghost" size="icon" aria-label={s.close} title={s.close} onClick={close}>
              <X />
            </Button>
          </header>

          {other && (
            <Button variant="outline" size="sm" className="justify-start" onClick={() => void open(other.id)}>
              <MessagesSquare /> {fmt(d.switchTo, { name: other.name || s.inbox.customer })}
            </Button>
          )}

          {loading || !conv ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> {s.loading}
            </p>
          ) : (
            <SupportChat
              key={conv.conversationId}
              conversationId={conv.conversationId}
              currentUserId={userId}
              initial={conv.messages}
              viewer="staff"
              compact
              autoMarkRead={false}
              channelSuffix=":dock"
            />
          )}
          {muted && <p className={cn("text-xs text-muted-foreground")}>{d.mutedNote}</p>}
        </section>
      )}
    </div>
  );
}
