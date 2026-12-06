"use client";

import { Loader2, MessagesSquare, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type ContactChannels, hasAnyChannel } from "@/lib/contact";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { subscribeAsUser } from "@/lib/supabase/realtime";
import { loadMySupportAction, supportUnreadAction } from "../actions";
import type { SupportThread } from "../queries";
import { ContactButtons } from "./contact-channels";
import { SupportChat } from "./support-chat";

export type LauncherMode =
  { kind: "customer"; userId: string; unread: number } | { kind: "guest"; loginHref: string } | { kind: "staff" };

/**
 * Always-visible button (bottom corner) that opens a panel to talk to the BAHITH team:
 * signed-in portal users chat live in the panel; visitors get the office's channels
 * and a sign-in link; staff get a link to the support inbox.
 */
export function SupportLauncher({ channels, mode }: { channels: ContactChannels; mode: LauncherMode }) {
  const { t } = useI18n();
  const s = t.support;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(mode.kind === "customer" ? mode.unread : 0);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [loadError, setLoadError] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const userId = mode.kind === "customer" ? mode.userId : null;
  // Opened by a team reply (not by the person): read receipts wait for interaction.
  const [autoOpened, setAutoOpened] = useState(false);
  const openRef = useRef(open);
  const pathRef = useRef(pathname);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const load = useCallback(async () => {
    // Fresh thread every time the panel opens: the chat must not start from a stale copy.
    setThread(null);
    setLoadError(false);
    const res = await loadMySupportAction();
    if (res.ok && res.data) setThread(res.data);
    else setLoadError(true);
  }, []);

  // A team reply pops the chat open (RLS limits the stream to the user's own conversation).
  useEffect(() => {
    if (!userId) return;
    return subscribeAsUser((supabase) =>
      supabase
        .channel(`support-badge:${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, (payload) => {
          const m = payload.new as { from_staff: boolean };
          if (!m.from_staff || openRef.current) return;
          if (pathRef.current.startsWith("/portal/support")) return; // the full page shows it
          setUnread((n) => n + 1);
          setAutoOpened(true);
          setOpen(true);
          void load();
        }),
    );
  }, [userId, load]);

  const close = useCallback(() => {
    setOpen(false);
    setAutoOpened(false);
    // The badge shows what is still unread on the server (a popup nobody touched stays unread).
    if (userId)
      void supportUnreadAction().then((res) => {
        if (res.ok && typeof res.data === "number") setUnread(res.data);
      });
  }, [userId]);

  const toggle = () => {
    if (open) return close();
    setOpen(true);
    setAutoOpened(false);
    if (mode.kind === "customer") {
      setUnread(0);
      void load();
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // The full support page already shows the chat.
  if (pathname.startsWith("/portal/support")) return null;

  return (
    <div className="print:hidden">
      {open && (
        <div
          id="support-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="support-panel-title"
          className="fixed end-4 bottom-20 z-50 grid max-h-[calc(100dvh-6.5rem)] w-[min(24rem,calc(100vw-2rem))] gap-3 overflow-y-auto rounded-xl border bg-background p-4 shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 id="support-panel-title" className="font-semibold">
                {s.title}
              </h2>
              <p className="text-xs text-muted-foreground">{s.subtitle}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={s.close} onClick={close}>
              <X />
            </Button>
          </div>

          {mode.kind === "customer" &&
            (thread ? (
              <SupportChat
                conversationId={thread.conversationId}
                currentUserId={mode.userId}
                initial={thread.messages}
                viewer="customer"
                compact
                autoMarkRead={!autoOpened}
              />
            ) : loadError ? (
              <div className="grid gap-2 text-sm">
                <p className="text-destructive">{s.loadFailed}</p>
                <Button variant="outline" size="sm" onClick={() => void load()}>
                  {t.common.retry}
                </Button>
              </div>
            ) : (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> {s.loading}
              </p>
            ))}

          {mode.kind === "guest" && (
            <Button asChild>
              <Link href={mode.loginHref}>
                <MessagesSquare /> {s.loginToChat}
              </Link>
            </Button>
          )}
          {mode.kind === "staff" && (
            <Button asChild>
              <Link href="/admin/support">
                <MessagesSquare /> {s.staffInbox}
              </Link>
            </Button>
          )}

          {hasAnyChannel(channels) ? (
            <div className="grid gap-2 border-t pt-3">
              <p className="text-xs text-muted-foreground">{s.otherChannels}</p>
              <ContactButtons channels={channels} />
            </div>
          ) : mode.kind === "guest" ? (
            <p className="text-xs text-muted-foreground">{s.noChannels}</p>
          ) : null}
        </div>
      )}

      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="support-panel"
        aria-label={unread > 0 ? `${s.launcher} — ${fmt(s.unread, { n: unread })}` : s.launcher}
        title={s.launcher}
        className="fixed end-4 bottom-4 z-50 inline-flex size-14 items-center justify-center rounded-full bg-secondary text-secondary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {open ? <X className="size-6" aria-hidden /> : <MessagesSquare className="size-6" aria-hidden />}
        {unread > 0 && !open && (
          <span className="absolute -top-1 -end-1 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
    </div>
  );
}
