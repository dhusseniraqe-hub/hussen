import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction } from "@/components/data/confirm-action";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteEventAction } from "@/features/calendar/actions";
import { EventDialog } from "@/features/calendar/components/event-dialog";
import { assignableStaff } from "@/features/orders/queries";
import { openOrderOptions } from "@/features/tasks/queries";
import { requireStaff } from "@/lib/auth/session";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { formatDate } from "@/lib/i18n/format";
import { monthGrid, monthKey, parseMonth, shiftMonth } from "@/lib/i18n/month";
import { fmt } from "@/lib/i18n/format";
import { LOCALE_META, TIME_ZONE } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.calendar.title };
}

const KIND_STYLE: Record<string, string> = {
  event: "bg-secondary/15 text-secondary dark:text-teal-300",
  order_due: "bg-accent/20 text-amber-900 dark:text-accent",
  task_due: "bg-muted text-foreground",
};

const baghdadDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; day?: string }>;
}) {
  const session = await requireStaff("/admin/calendar");
  const { t, locale } = await getI18n();
  if (!session.can("calendar.read")) return <ForbiddenState />;

  const sp = await searchParams;
  const today = todayInBaghdad();
  const { year, month } = parseMonth(sp.month, today);
  const grid = monthGrid(year, month);
  const selected =
    sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today.startsWith(monthKey(year, month)) ? today : grid[7]!;

  const supabase = await createClient();
  const { data: feed } = await supabase.rpc("calendar_feed", {
    p_from: `${grid[0]}T00:00:00+03:00`,
    p_to: `${grid[41]}T23:59:59+03:00`,
  });
  const byDay = new Map<string, NonNullable<typeof feed>>();
  for (const item of feed ?? []) {
    const key = baghdadDay(item.starts_at);
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  const canWrite = session.can("calendar.write");
  const [staff, orders] = canWrite ? await Promise.all([assignableStaff(), openOrderOptions()]) : [[], []];

  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const monthLabel = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  const dayItems = byDay.get(selected) ?? [];
  const timeFmt = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t.calendar.title}
        description={t.calendar.subtitle}
        actions={canWrite && <EventDialog day={selected} staff={staff} orders={orders} />}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{monthLabel}</CardTitle>
            <div className="flex items-center gap-1">
              <Button asChild variant="ghost" size="icon" aria-label={t.calendar.prev}>
                <Link href={`/admin/calendar?month=${monthKey(prev.year, prev.month)}`}>
                  <ChevronRight className="ltr:rotate-180" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/calendar">{t.calendar.today}</Link>
              </Button>
              <Button asChild variant="ghost" size="icon" aria-label={t.calendar.next}>
                <Link href={`/admin/calendar?month=${monthKey(next.year, next.month)}`}>
                  <ChevronLeft className="ltr:rotate-180" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-sm" role="grid">
              {t.calendar.weekdays.map((d) => (
                <div
                  key={d}
                  role="columnheader"
                  className="bg-muted px-2 py-1.5 text-center text-xs font-medium text-muted-foreground"
                >
                  {d}
                </div>
              ))}
              {grid.map((day) => {
                const items = byDay.get(day) ?? [];
                const inMonth = day.startsWith(monthKey(year, month));
                return (
                  <Link
                    key={day}
                    role="gridcell"
                    href={`/admin/calendar?month=${monthKey(year, month)}&day=${day}`}
                    aria-current={day === selected ? "date" : undefined}
                    aria-label={`${formatDate(day, locale)} — ${items.length}`}
                    className={cn(
                      "flex min-h-24 flex-col gap-1 bg-card p-1.5 transition-colors hover:bg-muted/60",
                      !inMonth && "bg-muted/30 text-muted-foreground",
                      day === selected && "ring-2 ring-secondary ring-inset",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                        day === today && "bg-primary font-bold text-primary-foreground",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {items.slice(0, 3).map((it) => (
                      <span
                        key={`${it.kind}-${it.id}`}
                        className={cn("truncate rounded px-1 py-0.5 text-[11px]", KIND_STYLE[it.kind])}
                      >
                        {it.title}
                      </span>
                    ))}
                    {items.length > 3 && (
                      <span className="text-[11px] text-muted-foreground">
                        {fmt(t.calendar.more, { n: items.length - 3 })}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              {(["event", "order_due", "task_due"] as const).map((k) => (
                <span key={k} className={cn("rounded px-2 py-0.5", KIND_STYLE[k])}>
                  {t.calendar.legend[k]}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{formatDate(selected, locale)}</CardTitle>
          </CardHeader>
          <CardContent>
            {dayItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.calendar.noEvents}</p>
            ) : (
              <ul className="grid gap-3">
                {dayItems.map((it) => (
                  <li key={`${it.kind}-${it.id}`} className="grid gap-1 rounded-lg border p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <span className={cn("rounded px-1.5 py-0.5 text-[11px]", KIND_STYLE[it.kind])}>
                        {it.kind === "event"
                          ? t.calendar.types[it.event_type as keyof typeof t.calendar.types]
                          : t.calendar.legend[it.kind as "order_due" | "task_due"]}
                      </span>
                      {it.kind === "event" && canWrite && (
                        <ConfirmAction
                          trigger={
                            <Button variant="ghost" size="icon" className="size-7" aria-label={t.ops.delete}>
                              <Trash2 className="text-destructive" />
                            </Button>
                          }
                          description={t.ops.confirmDelete}
                          confirmLabel={t.ops.delete}
                          destructive
                          action={deleteEventAction.bind(null, it.id)}
                          success={t.calendar.deleted}
                        />
                      )}
                    </div>
                    {it.href ? (
                      <Link href={it.href} className="font-medium hover:underline">
                        {it.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{it.title}</span>
                    )}
                    {!it.all_day && (
                      <span className="text-xs text-muted-foreground">{timeFmt.format(new Date(it.starts_at))}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
