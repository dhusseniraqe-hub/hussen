import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { InboxLive } from "@/features/support/components/inbox-live";
import { SupportPopupToggle } from "@/features/support/components/popup-toggle";
import { loadSupportInbox } from "@/features/support/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.support.inbox.title };
}

const FILTERS = ["open", "closed", "all"] as const;

export default async function SupportInboxPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const session = await requireStaff("/admin/support");
  const { t, locale } = await getI18n();
  if (!session.can("support.manage")) return <ForbiddenState />;
  const { filter: raw } = await searchParams;
  const filter = (FILTERS as readonly string[]).includes(raw ?? "") ? (raw as (typeof FILTERS)[number]) : "open";
  const rows = await loadSupportInbox(filter);
  const ib = t.support.inbox;
  const label = { open: ib.filterOpen, closed: ib.filterClosed, all: ib.filterAll };

  return (
    <>
      <InboxLive />
      <PageHeader title={ib.title} description={ib.subtitle} />
      <SupportPopupToggle />
      <nav aria-label={ib.title} className="mb-4 flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={`/admin/support?filter=${f}`}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm",
              f === filter ? "border-secondary bg-secondary/10 font-medium" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {label[f]}
          </Link>
        ))}
      </nav>
      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <EmptyState icon={MessagesSquare} title={ib.empty} />
          ) : (
            <ul className="divide-y">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/admin/support/${r.id}`}
                    className="flex items-start gap-3 rounded-md px-2 py-3 hover:bg-muted/60"
                  >
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cn("truncate", r.unread > 0 && "font-semibold")}>
                          {r.customer?.full_name || r.customer?.email || "—"}
                        </span>
                        {r.status === "closed" ? (
                          <Badge variant="muted">{ib.closed}</Badge>
                        ) : r.last_from_staff ? (
                          <Badge variant="secondary">{ib.answered}</Badge>
                        ) : (
                          <Badge variant="accent">{ib.waiting}</Badge>
                        )}
                      </span>
                      <span className="truncate text-sm text-muted-foreground" dir="auto">
                        {r.last_from_staff ? `${t.support.team}: ` : ""}
                        {r.last_message_preview}
                      </span>
                    </div>
                    <div className="grid justify-items-end gap-1 text-xs text-muted-foreground">
                      <time dateTime={r.last_message_at}>{formatDate(r.last_message_at, locale, true)}</time>
                      {r.unread > 0 && (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-white">
                          {r.unread}
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
