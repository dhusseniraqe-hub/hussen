import { Ban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { InvoiceStatusBadge } from "@/components/data/badges";
import { ConfirmAction } from "@/components/data/confirm-action";
import { PrintButton } from "@/components/data/print-button";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { voidInvoiceAction } from "@/features/finance/actions";
import { PaymentsTable } from "@/features/finance/components/payments-table";
import { getInvoice } from "@/features/finance/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.invoices.title };
}

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/invoices/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("finance.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getInvoice(id);
  if (!data) notFound();
  const { invoice: inv, customer, order, payments, office } = data;
  const confirmed = payments.filter((p) => p.status === "confirmed");

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <PrintButton label={t.invoices.print} hint={t.invoices.printHint} />
        {session.can("finance.write") && inv.status !== "void" && Number(inv.amount_paid) === 0 && (
          <ConfirmAction
            trigger={
              <Button variant="ghost">
                <Ban /> {t.invoices.void}
              </Button>
            }
            description={t.invoices.voidConfirm}
            confirmLabel={t.invoices.void}
            destructive
            action={voidInvoiceAction.bind(null, inv.id)}
            success={t.common.saved}
          />
        )}
      </div>

      {/* Printable invoice */}
      <Card className="print:border-0 print:shadow-none">
        <CardContent className="grid gap-8 py-2">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-center gap-3">
              <LogoMark className="size-12" />
              <div>
                <p className="text-lg font-bold">{office["office.name"] || t.common.appFullName}</p>
                <p className="text-sm text-muted-foreground" dir="ltr">
                  {[office["office.phone"], office["office.email"]].filter(Boolean).join(" · ")}
                </p>
                {office["office.address"] && (
                  <p className="text-sm text-muted-foreground">{office["office.address"]}</p>
                )}
              </div>
            </div>
            <div className="text-end">
              <h1 className="text-2xl font-bold">{t.invoices.title}</h1>
              <p className="font-mono" dir="ltr">
                {inv.invoice_number}
              </p>
              <div className="mt-2">
                <InvoiceStatusBadge status={inv.status} />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">{t.invoices.billTo}</p>
              <p className="font-medium">{customer?.full_name ?? "—"}</p>
              <p className="text-sm text-muted-foreground" dir="ltr">
                {[customer?.customer_number, customer?.phone].filter(Boolean).join(" · ")}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt className="text-muted-foreground">{t.invoices.issueDate}</dt>
              <dd>{formatDate(inv.issue_date, locale)}</dd>
              <dt className="text-muted-foreground">{t.invoices.dueDate}</dt>
              <dd>{formatDate(inv.due_date, locale)}</dd>
              {order && (
                <>
                  <dt className="text-muted-foreground">{t.invoices.order}</dt>
                  <dd>
                    <Link href={`/admin/orders/${order.id}`} className="font-mono hover:underline" dir="ltr">
                      {order.order_number}
                    </Link>
                  </dd>
                </>
              )}
            </dl>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 text-start font-medium">{t.orders.itemDescription}</th>
                <th className="py-2 text-end font-medium">{t.invoices.subtotal}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className="py-3">{order?.title ?? inv.notes ?? "—"}</td>
                <td className="py-3 text-end tabular-nums">{formatMoney(inv.subtotal, locale)}</td>
              </tr>
            </tbody>
          </table>

          <dl className="ms-auto grid w-full max-w-xs gap-2 text-sm">
            {[
              [t.invoices.subtotal, inv.subtotal],
              [t.invoices.discount, inv.discount],
              [t.invoices.total, inv.total],
              [t.invoices.paid, inv.amount_paid],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="tabular-nums">{formatMoney(value as number, locale)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 border-t pt-2 text-base font-bold">
              <dt>{t.invoices.balance}</dt>
              <dd className="tabular-nums">{formatMoney(inv.balance, locale)}</dd>
            </div>
          </dl>

          {confirmed.length > 0 && (
            <div className="hidden print:block">
              <p className="mb-2 font-medium">{t.invoices.payments}</p>
              <ul className="text-sm">
                {confirmed.map((p) => (
                  <li key={p.id} className="flex justify-between border-b py-1">
                    <span>
                      {formatDate(p.paid_at, locale)} · {t.payments.methods[p.method]} ·{" "}
                      <span dir="ltr">{p.payment_number}</span>
                    </span>
                    <span className="tabular-nums">{formatMoney(p.amount, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inv.notes && <p className="text-sm whitespace-pre-line text-muted-foreground">{inv.notes}</p>}
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>{t.invoices.payments}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.payments.empty}</p>
          ) : (
            <PaymentsTable
              payments={payments}
              canConfirm={session.can("payments.confirm")}
              canWrite={session.can("finance.write")}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
