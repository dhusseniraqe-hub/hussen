"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { notificationText } from "@/lib/i18n/notification-text";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  listNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type NotificationItem,
} from "../actions";

/**
 * Header bell with unread badge. New notifications arrive live through Supabase
 * Realtime (postgres_changes on notifications, RLS-filtered to the recipient).
 */
export function NotificationBell({ userId, allHref }: { userId: string; allHref: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const res = await listNotificationsAction(10);
    if (res.ok && res.data) {
      setItems(res.data.items);
      setUnread(res.data.unread);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
      channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
          (payload) => {
            const n = payload.new as NotificationItem;
            toast(notificationText(t, n.type, n.data, n.title));
            void load();
            router.refresh();
          },
        )
        .subscribe();
    } catch {
      /* realtime is an enhancement; the list still loads on open */
    }
    return () => {
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [userId, load, router, t]);

  return (
    <DropdownMenu onOpenChange={(o) => o && void load()}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={`${t.notifications.title}${unread ? ` (${unread})` : ""}`}
        >
          <Bell />
          {unread > 0 && (
            <span className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          {t.notifications.title}
          {unread > 0 && (
            <button
              type="button"
              className="text-xs font-normal text-secondary hover:underline"
              onClick={async () => {
                await markAllNotificationsReadAction();
                void load();
              }}
            >
              {t.notifications.markAll}
            </button>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t.notifications.empty}</p>
        ) : (
          items.map((n) => (
            <DropdownMenuItem key={n.id} asChild>
              <Link
                href={n.link ?? allHref}
                onClick={() => !n.read_at && void markNotificationReadAction(n.id)}
                className={cn("grid gap-0.5", !n.read_at && "bg-secondary/5")}
              >
                <span className={cn("text-sm", !n.read_at && "font-medium")}>
                  {notificationText(t, n.type, n.data, n.title)}
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(n.created_at, locale, true)}</span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={allHref} className="justify-center text-sm text-secondary">
            {t.notifications.viewAll}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
