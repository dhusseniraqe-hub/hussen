import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceStatusBadge, PaymentStatusBadge } from "@/components/data/badges";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { myInvoices } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.portalNav.invoices };
}

export default async function PortalInvoicesPage() {
  await requirePortalUser("/portal/invoices");
  const { t, locale } = await getI18n();
  const { invoices, payments } = await myInvoices();
  return (
    <div className="grid gap-6">
      <PageHeader title={t.portalNav.invoices} />
      <Card>
        <CardHeader>
          <CardTitle>{t.invoices.title}</CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <EmptyState icon={FileText} title={t.invoices.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.invoices.number}</TableHead>
                  <TableHead>{t.invoices.issueDate}</TableHead>
                  <TableHead>{t.invoices.dueDate}</TableHead>
                  <TableHead>{t.invoices.total}</TableHead>
                  <TableHead>{t.invoices.balance}</TableHead>
                  <TableHead>{t.invoices.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {i.order_id ? (
                        <Link href={`/portal/orders/${i.order_id}`} className="hover:underline">
                          {i.invoice_number}
                        </Link>
                      ) : (
                        i.invoice_number
                      )}
                    </TableCell>
                    <TableCell>{formatDate(i.issue_date, locale)}</TableCell>
                    <TableCell>{formatDate(i.due_date, locale)}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatMoney(i.total, locale)}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap">{formatMoney(i.balance, locale)}</TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={i.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.payments.title}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.payments.empty}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.payments.number}</TableHead>
                  <TableHead>{t.payments.amount}</TableHead>
                  <TableHead>{t.payments.method}</TableHead>
                  <TableHead>{t.payments.purpose}</TableHead>
                  <TableHead>{t.payments.paidAt}</TableHead>
                  <TableHead>{t.payments.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {p.order_id ? (
                        <Link href={`/portal/orders/${p.order_id}`} className="hover:underline">
                          {p.payment_number}
                        </Link>
                      ) : (
                        p.payment_number
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatMoney(p.amount, locale)}</TableCell>
                    <TableCell>{t.payments.methods[p.method]}</TableCell>
                    <TableCell>{t.payments.purposes[p.purpose]}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(p.paid_at ?? p.created_at, locale)}</TableCell>
                    <TableCell>
                      <PaymentStatusBadge status={p.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
