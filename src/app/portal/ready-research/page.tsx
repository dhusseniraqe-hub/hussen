import { BookCopy, Clock, Download, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReadyResearchCard } from "@/features/ready-research/components/item-card";
import { listPublishedReadyResearch, myReadyResearch } from "@/features/ready-research/queries";
import { SubscriptionPayDialog } from "@/features/subscriptions/components/plan-controls";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.title };
}

type Joined = { id: string; title: string } | null;

export default async function PortalReadyResearchPage() {
  const session = await requirePortalUser("/portal/ready-research");
  const { t, locale } = await getI18n();
  const [mine, catalog] = await Promise.all([
    myReadyResearch(session.userId),
    listPublishedReadyResearch({ limit: 12 }),
  ]);
  const rr = t.readyResearch;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={rr.title}
        description={rr.subtitle}
        actions={
          <Button asChild variant="outline">
            <Link href="/ready-research">{rr.viewAll}</Link>
          </Button>
        }
      />

      {mine.openInvoices.map((inv) => {
        const item = inv.ready_research as unknown as Joined;
        return (
          <Alert key={inv.id} variant="warning">
            <Receipt />
            <AlertTitle>
              {fmt(rr.openInvoice, { number: inv.invoice_number ?? "" })} · {item?.title}
            </AlertTitle>
            <AlertDescription className="grid gap-3">
              <span>{fmt(rr.openInvoiceBody, { amount: formatMoney(inv.balance, locale) })}</span>
              {inv.pending > 0 ? (
                <span className="flex items-center gap-2 font-medium">
                  <Clock className="size-4" aria-hidden /> {rr.pendingConfirm}
                </span>
              ) : (
                <span>
                  <SubscriptionPayDialog invoiceId={inv.id} kind="readyResearch" />
                </span>
              )}
            </AlertDescription>
          </Alert>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle>{rr.myTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {mine.purchases.length === 0 ? (
            <EmptyState icon={BookCopy} title={rr.myEmpty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{rr.fields.title}</TableHead>
                  <TableHead>{rr.purchasedAt}</TableHead>
                  <TableHead>{rr.price}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {mine.purchases.map((p) => {
                  const item = p.ready_research as unknown as Joined;
                  if (!item) return null;
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Link href={`/ready-research/${item.id}`} className="font-medium hover:underline">
                          {item.title}
                        </Link>
                      </TableCell>
                      <TableCell>{formatDate(p.created_at, locale)}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatMoney(p.price_paid, locale)}</TableCell>
                      <TableCell>
                        <Button asChild size="sm">
                          <a href={`/portal/ready-research/${item.id}/download`}>
                            <Download /> {rr.download}
                          </a>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <section className="grid gap-4">
        <h2 className="text-lg font-semibold">{rr.browse}</h2>
        {catalog.length === 0 ? (
          <EmptyState icon={BookCopy} title={rr.emptyPublic} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((item) => (
              <ReadyResearchCard key={item.id} item={item} href={`/ready-research/${item.id}`} t={t} locale={locale} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
