import { FileSpreadsheet, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/data/print-button";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bars } from "@/features/reports/components/bars";
import { StatementPicker } from "@/features/reports/components/statement-picker";
import { customerStatement, financeReport, operationsReport } from "@/features/reports/queries";
import { requireStaff } from "@/lib/auth/session";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { reportRange } from "@/lib/validation/finance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.reports.title };
}

type SP = Promise<{ tab?: string; from?: string; to?: string; customer?: string }>;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/reports");
  const { t, locale } = await getI18n();
  if (!session.can("reports.view")) return <ForbiddenState />;
  const sp = await searchParams;
  const canFinance = session.can("finance.read");
  const requested = sp.tab ?? (canFinance ? "finance" : "operations");
  const tab: "finance" | "operations" | "statement" =
    canFinance && (requested === "finance" || requested === "statement") ? requested : "operations";
  const { from, to } = reportRange(sp, todayInBaghdad());
  const money = (v: number) => formatMoney(v, locale);
  const num = (v: number) => formatNumber(v, locale);
  const canExport = session.can("reports.export");
  const exportHref = (format: "xlsx" | "csv") =>
    `/admin/reports/export?${new URLSearchParams({ tab, format, from, to, ...(sp.customer ? { customer: sp.customer } : {}) })}`;

  const tabs = [
    ...(canFinance ? [{ key: "finance", label: t.reports.finance }] : []),
    { key: "operations", label: t.reports.operations },
    ...(canFinance ? [{ key: "statement", label: t.reports.statement }] : []),
  ];

  const statementCustomer =
    tab === "statement" && sp.customer && /^[0-9a-f-]{36}$/.test(sp.customer) ? sp.customer : null;
  const [fin, ops, st] = await Promise.all([
    tab === "finance" ? financeReport(from, to) : null,
    tab === "operations" ? operationsReport(from, to) : null,
    statementCustomer ? customerStatement(statementCustomer) : null,
  ]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t.reports.title}
        description={t.reports.subtitle}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {canExport && (tab !== "statement" || st?.customer) && (
              <>
                <Button asChild variant="outline">
                  <a href={exportHref("xlsx")}>
                    <FileSpreadsheet /> {t.reports.exportExcel}
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={exportHref("csv")}>
                    <FileText /> {t.reports.exportCsv}
                  </a>
                </Button>
              </>
            )}
            <PrintButton label={t.reports.print} />
          </div>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <nav className="flex gap-1 rounded-md bg-muted p-1" aria-label={t.reports.title}>
          {tabs.map((tb) => (
            <Button
              key={tb.key}
              asChild
              size="sm"
              variant="ghost"
              className={cn(tab === tb.key && "bg-background shadow-xs")}
            >
              <Link
                href={`/admin/reports?${new URLSearchParams({ tab: tb.key, from, to })}`}
                aria-current={tab === tb.key ? "page" : undefined}
              >
                {tb.label}
              </Link>
            </Button>
          ))}
        </nav>
        {tab !== "statement" && (
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value={tab} />
            <div className="grid gap-1">
              <Label htmlFor="r-from">{t.reports.from}</Label>
              <Input id="r-from" name="from" type="date" dir="ltr" defaultValue={from} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="r-to">{t.reports.to}</Label>
              <Input id="r-to" name="to" type="date" dir="ltr" defaultValue={to} />
            </div>
            <Button type="submit" variant="secondary">
              {t.reports.apply}
            </Button>
          </form>
        )}
      </div>

      <p className="hidden text-sm print:block">
        {tabs.find((x) => x.key === tab)?.label} — {formatDate(from, locale)} → {formatDate(to, locale)} ·{" "}
        {t.reports.generatedAt} {formatDate(new Date(), locale, true)}
      </p>

      {fin && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t.reports.revenue} value={money(fin.revenue)} />
            <Stat label={t.reports.expenses} value={money(fin.expenses)} />
            <Stat label={t.reports.net} value={money(fin.revenue - fin.expenses)} />
            <Stat label={t.reports.refunded} value={money(fin.refunded)} />
            <Stat label={t.reports.receivables} value={money(fin.receivables)} />
            <Stat label={t.reports.invoicesOutstanding} value={money(fin.invoices_outstanding)} />
            <Stat label={t.reports.invoicesOverdue} value={num(fin.invoices_overdue)} />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t.reports.byMethod}</CardTitle>
              </CardHeader>
              <CardContent>
                {fin.by_method.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.reports.noData}</p>
                ) : (
                  <Bars
                    items={fin.by_method.map((m) => ({
                      label: (t.payments.methods as Record<string, string>)[m.key] ?? m.key,
                      value: Number(m.amount),
                    }))}
                    format={money}
                  />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t.reports.byCategory}</CardTitle>
              </CardHeader>
              <CardContent>
                {fin.expenses_by_category.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.reports.noData}</p>
                ) : (
                  <Bars
                    items={fin.expenses_by_category.map((c) => ({
                      label: (t.expenses.categories as Record<string, string>)[c.key] ?? c.key,
                      value: Number(c.amount),
                    }))}
                    format={money}
                  />
                )}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t.reports.byMonth}</CardTitle>
            </CardHeader>
            <CardContent>
              {fin.by_month.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.reports.noData}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t.reports.month}</TableHead>
                      <TableHead>{t.reports.revenue}</TableHead>
                      <TableHead>{t.reports.expenses}</TableHead>
                      <TableHead>{t.reports.net}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fin.by_month.map((m) => (
                      <TableRow key={m.month}>
                        <TableCell dir="ltr" className="text-start">
                          {m.month}
                        </TableCell>
                        <TableCell>{money(Number(m.revenue))}</TableCell>
                        <TableCell>{money(Number(m.expenses))}</TableCell>
                        <TableCell className="font-medium">{money(Number(m.revenue) - Number(m.expenses))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {ops && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t.reports.created} value={num(ops.created)} />
            <Stat label={t.reports.completed} value={num(ops.completed)} />
            <Stat label={t.reports.cancelled} value={num(ops.cancelled)} />
            <Stat label={t.reports.open} value={num(ops.open)} />
            {(canFinance || session.can("orders.write")) && (
              <Stat label={t.reports.billed} value={money(Number(ops.billed))} />
            )}
            <Stat label={t.reports.onTime} value={ops.on_time_rate === null ? "—" : `${num(ops.on_time_rate)}%`} />
            <Stat
              label={t.reports.turnaround}
              value={ops.avg_turnaround_days === null ? "—" : num(ops.avg_turnaround_days)}
            />
          </div>
          <div className="grid gap-6 xl:grid-cols-3">
            {(
              [
                [
                  t.reports.byStatus,
                  ops.by_status.map((s) => ({
                    label: (t.orderStatus as Record<string, string>)[s.key] ?? s.key,
                    value: Number(s.count),
                  })),
                ],
                [
                  t.reports.byService,
                  ops.by_service.map((s) => ({
                    label: (locale === "en" && s.key_en) || s.key,
                    value: Number(s.count),
                  })),
                ],
                [t.reports.byAssignee, ops.by_assignee.map((s) => ({ label: s.key, value: Number(s.count) }))],
              ] as const
            ).map(([title, items]) => (
              <Card key={title}>
                <CardHeader>
                  <CardTitle>{title}</CardTitle>
                </CardHeader>
                <CardContent>
                  {items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t.reports.noData}</p>
                  ) : (
                    <Bars items={[...items]} format={num} />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {tab === "statement" && (
        <Card>
          <CardHeader className="print:hidden">
            <StatementPicker
              current={
                st?.customer
                  ? {
                      id: st.customer.id,
                      full_name: st.customer.full_name,
                      customer_number: st.customer.customer_number,
                      phone: null,
                    }
                  : null
              }
            />
          </CardHeader>
          <CardContent>
            {!st?.customer ? (
              <EmptyState title={t.reports.selectCustomer} />
            ) : st.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.reports.noData}</p>
            ) : (
              <>
                <p className="mb-3 font-medium">
                  {st.customer.full_name}{" "}
                  <span className="text-sm text-muted-foreground" dir="ltr">
                    {st.customer.customer_number}
                  </span>
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t.reports.date}</TableHead>
                      <TableHead>{t.reports.reference}</TableHead>
                      <TableHead>{t.reports.description}</TableHead>
                      <TableHead>{t.reports.debit}</TableHead>
                      <TableHead>{t.reports.credit}</TableHead>
                      <TableHead>{t.reports.balance}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {st.rows.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-nowrap">{formatDate(r.entry_date, locale)}</TableCell>
                        <TableCell className="font-mono text-xs" dir="ltr">
                          {r.reference}
                        </TableCell>
                        <TableCell>
                          {(t.reports.entryKinds as Record<string, string>)[r.kind] ?? r.kind}
                          {r.description
                            ? ` — ${(t.payments.methods as Record<string, string>)[r.description] ?? r.description}`
                            : ""}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{r.debit ? money(r.debit) : ""}</TableCell>
                        <TableCell className="whitespace-nowrap">{r.credit ? money(r.credit) : ""}</TableCell>
                        <TableCell className="font-medium whitespace-nowrap">{money(r.balance)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
