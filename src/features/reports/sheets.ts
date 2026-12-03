import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import type { Sheet } from "@/lib/files/tabular";
import type { FinanceReport, OperationsReport } from "./queries";

/** Report → export sheets. Amounts are numbers (IQD) so spreadsheets can compute with them. */
export function financeSheets(r: FinanceReport, t: Dictionary): Sheet[] {
  const methods = t.payments.methods as Record<string, string>;
  const cats = t.expenses.categories as Record<string, string>;
  return [
    {
      name: t.reports.finance,
      columns: [t.reports.description, t.reports.amount],
      rows: [
        [t.reports.revenue, r.revenue],
        [t.reports.refunded, r.refunded],
        [t.reports.expenses, r.expenses],
        [t.reports.net, r.revenue - r.expenses],
        [t.reports.receivables, r.receivables],
        [t.reports.invoicesOutstanding, r.invoices_outstanding],
        [t.reports.invoicesOverdue, r.invoices_overdue],
      ],
    },
    {
      name: t.reports.byMonth,
      columns: [t.reports.month, t.reports.revenue, t.reports.expenses, t.reports.net],
      rows: r.by_month.map((m) => [
        m.month,
        Number(m.revenue),
        Number(m.expenses),
        Number(m.revenue) - Number(m.expenses),
      ]),
    },
    {
      name: t.reports.byMethod,
      columns: [t.payments.method, t.reports.count, t.reports.amount],
      rows: r.by_method.map((m) => [methods[m.key] ?? m.key, Number(m.count ?? 0), Number(m.amount ?? 0)]),
    },
    {
      name: t.reports.byCategory,
      columns: [t.expenses.category, t.reports.amount],
      rows: r.expenses_by_category.map((c) => [cats[c.key] ?? c.key, Number(c.amount ?? 0)]),
    },
  ];
}

export function operationsSheets(r: OperationsReport, t: Dictionary, locale: Locale): Sheet[] {
  const statuses = t.orderStatus as Record<string, string>;
  return [
    {
      name: t.reports.operations,
      columns: [t.reports.description, t.reports.count],
      rows: [
        [t.reports.created, r.created],
        [t.reports.completed, r.completed],
        [t.reports.cancelled, r.cancelled],
        [t.reports.open, r.open],
        [t.reports.billed, Number(r.billed)],
        [t.reports.onTime, r.on_time_rate === null ? "" : `${r.on_time_rate}%`],
        [t.reports.turnaround, r.avg_turnaround_days ?? ""],
      ],
    },
    {
      name: t.reports.byStatus,
      columns: [t.orders.status, t.reports.count],
      rows: r.by_status.map((s) => [statuses[s.key] ?? s.key, Number(s.count ?? 0)]),
    },
    {
      name: t.reports.byService,
      columns: [t.orders.service, t.reports.count, t.reports.amount],
      rows: r.by_service.map((s) => [
        (locale === "en" && s.key_en) || s.key,
        Number(s.count ?? 0),
        Number(s.amount ?? 0),
      ]),
    },
    {
      name: t.reports.byAssignee,
      columns: [t.orders.assignedTo, t.reports.count, t.reports.completed],
      rows: r.by_assignee.map((s) => [s.key, Number(s.count ?? 0), Number(s.completed ?? 0)]),
    },
  ];
}

export function statementSheet(
  rows: {
    entry_date: string;
    kind: string;
    reference: string | null;
    description: string | null;
    debit: number;
    credit: number;
    balance: number;
  }[],
  t: Dictionary,
  title: string,
): Sheet[] {
  const kinds = t.reports.entryKinds as Record<string, string>;
  const methods = t.payments.methods as Record<string, string>;
  return [
    {
      name: title,
      columns: [
        t.reports.date,
        t.reports.reference,
        t.reports.description,
        t.reports.debit,
        t.reports.credit,
        t.reports.balance,
      ],
      rows: rows.map((r) => [
        r.entry_date,
        r.reference ?? "",
        `${kinds[r.kind] ?? r.kind}${r.description ? ` — ${methods[r.description] ?? r.description}` : ""}`,
        r.debit,
        r.credit,
        r.balance,
      ]),
    },
  ];
}
