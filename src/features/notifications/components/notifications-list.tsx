"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { notificationText } from "@/lib/i18n/notification-text";
import { cn } from "@/lib/utils";
import { markAllNotificationsReadAction, markNotificationReadAction, type NotificationItem } from "../actions";

export function NotificationsList({ items }: { items: NotificationItem[] }) {
  const { t, locale } = useI18n();
  const { pending, run } = useActionForm();
  const unread = items.some((n) => !n.read_at);
  return (
    <div className="grid gap-3">
      {unread && (
        <Button
          variant="outline"
          className="w-fit"
          disabled={pending}
          onClick={() => run(() => markAllNotificationsReadAction())}
        >
          <CheckCheck /> {t.notifications.markAll}
        </Button>
      )}
      {items.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t.notifications.empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.link ?? "#"}
                onClick={() => !n.read_at && void markNotificationReadAction(n.id)}
                className={cn("grid gap-0.5 px-4 py-3 hover:bg-muted/50", !n.read_at && "bg-secondary/5")}
              >
                <span className={cn("text-sm", !n.read_at && "font-semibold")}>
                  {notificationText(t, n.type, n.data, n.title)}
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(n.created_at, locale, true)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
