import { ClipboardList, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusBadge, PriorityBadge, ProgressBar } from "@/components/data/badges";
import { FilterBar } from "@/components/data/filter-bar";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listOrders, ORDERS_PAGE_SIZE } from "@/features/orders/queries";
import { requireStaff } from "@/lib/auth/session";
import { dueState, todayInBaghdad } from "@/lib/i18n/dates";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { listParams } from "@/lib/validation/operations";
import { Constants, type Enums } from "@/types/database";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function OrdersPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/orders");
  const { t, locale } = await getI18n();
  const canAll = session.can("orders.read_all");
  if (!canAll && !session.can("orders.read_assigned")) return <ForbiddenState />;

  const { q, page, one } = listParams(await searchParams);
  const E = Constants.public.Enums;
  const status = (E.order_status as readonly string[]).includes(one("status"))
    ? (one("status") as Enums<"order_status">)
    : null;
  const priority = (E.order_priority as readonly string[]).includes(one("priority"))
    ? (one("priority") as Enums<"order_priority">)
    : null;
  // Employees only ever see their own orders (RLS); the filter is for managers.
  const assignee = one("assignee") === "mine" ? ("mine" as const) : null;
  const overdue = one("overdue") === "1";
  const archived = one("archived") === "1";

  const { rows, total } = await listOrders({ q, status, priority, assignee, overdue, archived, page }, session.userId);
  const canMoney = session.can("finance.read") || session.can("orders.write");
  const today = todayInBaghdad();

  return (
    <>
      <PageHeader
        title={t.orders.title}
        description={t.orders.subtitle}
        actions={
          session.can("orders.write") && (
            <Button asChild>
              <Link href="/admin/orders/new">
                <Plus /> {t.orders.new}
              </Link>
            </Button>
          )
        }
      />
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar t={t} basePath="/admin/orders" q={q} placeholder={t.orders.searchPlaceholder}>
            <NativeSelect name="status" defaultValue={status ?? ""} aria-label={t.orders.status} className="w-44">
              <option value="">{t.orders.filters.allStatuses}</option>
              {E.order_status.map((s) => (
                <option key={s} value={s}>
                  {t.orderStatus[s]}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect name="priority" defaultValue={priority ?? ""} aria-label={t.orders.priority} className="w-40">
              <option value="">{t.orders.filters.allPriorities}</option>
              {E.order_priority.map((p) => (
                <option key={p} value={p}>
                  {t.orders.priorities[p]}
                </option>
              ))}
            </NativeSelect>
            {canAll && (
              <NativeSelect
                name="assignee"
                defaultValue={assignee ?? ""}
                aria-label={t.orders.assignedTo}
                className="w-40"
              >
                <option value="">{t.orders.filters.anyone}</option>
                <option value="mine">{t.orders.filters.mine}</option>
              </NativeSelect>
            )}
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="overdue"
                value="1"
                defaultChecked={overdue}
                className="size-4 accent-secondary"
              />
              {t.orders.filters.overdue}
            </label>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="archived"
                value="1"
                defaultChecked={archived}
                className="size-4 accent-secondary"
              />
              {t.ops.showArchived}
            </label>
          </FilterBar>

          {rows.length === 0 ? (
            <EmptyState icon={ClipboardList} title={t.orders.empty} description={t.orders.emptyHint} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.orders.number}</TableHead>
                  <TableHead>{t.orders.orderTitle}</TableHead>
                  <TableHead>{t.orders.customer}</TableHead>
                  <TableHead>{t.orders.status}</TableHead>
                  <TableHead>{t.orders.priority}</TableHead>
                  <TableHead>{t.orders.dueDate}</TableHead>
                  <TableHead>{t.orders.progress}</TableHead>
                  <TableHead>{t.orders.assignedTo}</TableHead>
                  {canMoney && <TableHead>{t.orders.remaining}</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((o) => {
                  const due = dueState(o.due_date, o.status, today);
                  return (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs whitespace-nowrap" dir="ltr">
                        <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                          {o.order_number}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-64">
                        <Link href={`/admin/orders/${o.id}`} className="line-clamp-2 font-medium hover:underline">
                          {o.title}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Link href={`/admin/customers/${o.customer_id}`} className="hover:underline">
                          {o.customer_name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={o.status} />
                      </TableCell>
                      <TableCell>
                        <PriorityBadge priority={o.priority} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(o.due_date, locale)}
                        {due === "overdue" && (
                          <Badge variant="destructive" className="ms-2">
                            {t.orders.overdue}
                          </Badge>
                        )}
                        {due === "today" && (
                          <Badge variant="accent" className="ms-2">
                            {t.orders.dueToday}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <ProgressBar value={o.progress} label={t.orders.progress} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{o.assignee_name ?? t.orders.unassigned}</TableCell>
                      {canMoney && (
                        <TableCell className="whitespace-nowrap">{formatMoney(o.remaining, locale)}</TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={ORDERS_PAGE_SIZE}
            basePath="/admin/orders"
            params={{
              q: q || undefined,
              status: status ?? undefined,
              priority: priority ?? undefined,
              assignee: assignee ?? undefined,
              overdue: overdue ? "1" : undefined,
              archived: archived ? "1" : undefined,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
