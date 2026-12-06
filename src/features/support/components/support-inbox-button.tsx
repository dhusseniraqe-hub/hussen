"use client";

import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { subscribeAsUser } from "@/lib/supabase/realtime";
import { supportUnreadAction } from "../actions";

/**
 * Admin header shortcut to the support inbox. The badge counts conversations
 * waiting on a reply and refreshes live (support_messages stream, RLS-limited
 * to the staff member's office).
 */
export function SupportInboxButton({ userId }: { userId: string }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [waiting, setWaiting] = useState(0);

  const refresh = useCallback(async () => {
    const res = await supportUnreadAction();
    if (res.ok && typeof res.data === "number") setWaiting(res.data);
  }, []);

  useEffect(() => {
    // Async fetch: state is set after the await, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Debounced: a burst of inserts/read receipts triggers one count query.
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 400);
    };
    const stop = subscribeAsUser((supabase) =>
      supabase
        .channel(`support-inbox-badge:${userId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "support_messages" }, schedule),
    );
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [userId, refresh]);

  // Opening a conversation marks it read; recount after navigating.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [pathname, refresh]);

  const label = waiting > 0 ? `${t.nav.support} — ${fmt(t.support.waitingCount, { n: waiting })}` : t.nav.support;
  return (
    <Button asChild variant="ghost" size="icon" className="relative" title={label}>
      <Link href="/admin/support" aria-label={label}>
        <MessagesSquare />
        {waiting > 0 && (
          <span className="absolute -top-0.5 -end-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
            {waiting > 9 ? "9+" : waiting}
          </span>
        )}
      </Link>
    </Button>
  );
}
