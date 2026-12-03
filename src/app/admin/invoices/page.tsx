import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceStatusBadge } from "@/components/data/badges";
import { FilterBar } from "@/components/data/filter-bar";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FINANCE_PAGE_SIZE, listInvoices } from "@/features/finance/queries";
import { requireStaff } from "@/lib/auth/session";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { listParams } from "@/lib/validation/operations";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.invoices.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function InvoicesPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/invoices");
  const { t, locale } = await getI18n();
  if (!session.can("finance.read")) return <ForbiddenState />;
  const { q, page, one } = listParams(await searchParams);
  const filter =
    one("filter") === "open" || one("filter") === "overdue" ? (one("filter") as "open" | "overdue") : "all";
  const { rows, total } = await listInvoices({ filter, q, page });
  const today = todayInBaghdad();

  return (
    <>
      <PageHeader title={t.invoices.title} description={t.invoices.subtitle} />
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar t={t} basePath="/admin/invoices" q={q} placeholder={t.invoices.number}>
            <NativeSelect name="filter" defaultValue={filter} aria-label={t.invoices.status} className="w-44">
              {(["all", "open", "overdue"] as const).map((f) => (
                <option key={f} value={f}>
                  {t.invoices.filters[f]}
                </option>
              ))}
            </NativeSelect>
          </FilterBar>
          {rows.length === 0 ? (
            <EmptyState icon={FileText} title={t.invoices.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.invoices.number}</TableHead>
                  <TableHead>{t.invoices.customer}</TableHead>
                  <TableHead>{t.invoices.order}</TableHead>
                  <TableHead>{t.invoices.issueDate}</TableHead>
                  <TableHead>{t.invoices.dueDate}</TableHead>
                  <TableHead>{t.invoices.total}</TableHead>
                  <TableHead>{t.invoices.balance}</TableHead>
                  <TableHead>{t.invoices.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((i) => {
                  const overdue =
                    (i.status === "issued" || i.status === "partially_paid") && i.due_date && i.due_date < today;
                  return (
                    <TableRow key={i.id}>
                      <TableCell className="font-mono text-xs" dir="ltr">
                        <Link href={`/admin/invoices/${i.id}`} className="hover:underline">
                          {i.invoice_number}
                        </Link>
                      </TableCell>
                      <TableCell>{i.customer_name}</TableCell>
                      <TableCell className="font-mono text-xs" dir="ltr">
                        {i.order_id ? (
                          <Link href={`/admin/orders/${i.order_id}`} className="hover:underline">
                            {i.order_number}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(i.issue_date, locale)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(i.due_date, locale)}
                        {overdue && (
                          <Badge variant="destructive" className="ms-2">
                            {t.invoices.overdue}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatMoney(i.total, locale)}</TableCell>
                      <TableCell className="font-medium whitespace-nowrap">{formatMoney(i.balance, locale)}</TableCell>
                      <TableCell>
                        <InvoiceStatusBadge status={i.status} />
                      </TableCell>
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
            pageSize={FINANCE_PAGE_SIZE}
            basePath="/admin/invoices"
            params={{ q: q || undefined, filter: filter !== "all" ? filter : undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
