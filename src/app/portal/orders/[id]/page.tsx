import { Download, FileText } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderStatusBadge, PaymentStatusBadge, ProgressBar, ScanBadge } from "@/components/data/badges";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { OrderChat } from "@/features/chat/components/order-chat";
import { loadChat } from "@/features/chat/queries";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { GatewayCheckout } from "@/features/portal/components/gateway-checkout";
import { QuotationResponse, ReceiptPayment, RevisionRequest } from "@/features/portal/components/order-actions";
import { myOrder } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { ORDER_STATUSES } from "@/lib/domain/order-status";
import { formatBytes } from "@/lib/files/format";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { sandboxGatewayEnabled } from "@/lib/integrations/payments/sandbox";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.myOrders.title };
}

// The "happy path" shown as a stepper; revision/cancelled are shown as badges.
const STEPS = [
  "new",
  "quotation",
  "awaiting_payment",
  "in_progress",
  "under_review",
  "ready_for_delivery",
  "completed",
] as const;

export default async function MyOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePortalUser(`/portal/orders/${id}`);
  const { t, locale } = await getI18n();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await myOrder(id);
  if (!data) notFound(); // RLS: other students' orders are simply not found
  const { order: o, quotations, documents, payments, invoice, history, service } = data;
  const chat = await loadChat(o.id);

  const pendingQuote = quotations.find((q) => q.status === "sent");
  const acceptedQuote = quotations.find((q) => q.status === "accepted");
  const pendingPayments = payments.filter((p) => p.status === "pending").reduce((s, p) => s + Number(p.amount), 0);
  const remainingPayable = Math.max(0, Number(o.remaining) - pendingPayments);
  const depositDue = Math.max(0, Number(o.deposit_required) - Number(o.amount_paid) - pendingPayments);
  const canPay = !["new", "quotation", "cancelled"].includes(o.status) && remainingPayable > 0;
  const stepIndex = STEPS.indexOf(o.status as (typeof STEPS)[number]);
  const lastReached =
    stepIndex >= 0 ? stepIndex : Math.max(...history.map((h) => STEPS.indexOf(h.to_status as (typeof STEPS)[number])));
  const myDocs = documents.filter((d) => d.owner_profile_id === session.userId);
  const teamDocs = documents.filter((d) => d.owner_profile_id !== session.userId);
  const serviceName = service ? (locale === "en" && service.name_en) || service.name_ar : null;

  const fileList = (list: typeof documents) =>
    list.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t.documents.empty}</p>
    ) : (
      <ul className="divide-y">
        {list.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="flex items-center gap-2">
              <FileText className="size-4 text-muted-foreground" aria-hidden />
              {d.title}
              {d.latest && (
                <span className="text-xs text-muted-foreground">
                  · {formatBytes(Number(d.latest.size_bytes), locale)}
                </span>
              )}
            </span>
            {d.latest && (
              <span className="flex items-center gap-2">
                <ScanBadge status={d.latest.scan_status as "clean"} />
                {(d.latest.scan_status === "clean" || d.latest.scan_status === "skipped") && (
                  <Button asChild size="sm" variant="outline">
                    <a href={`/portal/files/${d.latest.id}`}>
                      <Download /> {t.documents.download}
                    </a>
                  </Button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="grid gap-6">
      <PageHeader
        title={o.title}
        description={`${o.order_number ?? ""}${serviceName ? ` · ${serviceName}` : ""}`}
        actions={(o.status === "ready_for_delivery" || o.status === "completed") && <RevisionRequest orderId={o.id} />}
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>{t.myOrders.timeline}</CardTitle>
          <div className="flex items-center gap-3">
            <OrderStatusBadge status={o.status} />
            <ProgressBar value={o.progress} label={t.orders.progress} />
          </div>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-2 sm:grid-cols-7" aria-label={t.myOrders.timeline}>
            {STEPS.map((s, i) => (
              <li
                key={s}
                className="flex items-center gap-2 sm:flex-col sm:text-center"
                aria-current={o.status === s ? "step" : undefined}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                    i < lastReached && "border-secondary bg-secondary text-secondary-foreground",
                    i === lastReached && "border-secondary text-secondary ring-4 ring-secondary/20",
                  )}
                >
                  {i + 1}
                </span>
                <span className={cn("text-xs", i <= lastReached ? "text-foreground" : "text-muted-foreground")}>
                  {t.orderStatus[s]}
                </span>
              </li>
            ))}
          </ol>
          {(o.status === "revision" || o.status === "cancelled") && (
            <p className="mt-3 text-sm">
              <OrderStatusBadge status={o.status} /> {o.status === "cancelled" && o.cancel_reason}
            </p>
          )}
          <ul className="mt-4 grid gap-1 border-t pt-3 text-xs text-muted-foreground">
            {history
              .filter((h) => ORDER_STATUSES.includes(h.to_status))
              .map((h) => (
                <li key={h.id}>
                  {formatDate(h.changed_at, locale, true)} — {t.orderStatus[h.to_status]}
                  {h.note ? `: ${h.note}` : ""}
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid h-fit gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t.myOrders.quotation}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {pendingQuote ? (
                <>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <dt className="text-muted-foreground">{t.myOrders.quotationAmount}</dt>
                    <dd className="text-lg font-bold">{formatMoney(pendingQuote.amount, locale)}</dd>
                    <dt className="text-muted-foreground">{t.myOrders.quotationDeposit}</dt>
                    <dd>{formatMoney(pendingQuote.deposit_amount, locale)}</dd>
                    {pendingQuote.valid_until && (
                      <>
                        <dt className="text-muted-foreground">{t.myOrders.validUntil}</dt>
                        <dd>{formatDate(pendingQuote.valid_until, locale)}</dd>
                      </>
                    )}
                  </dl>
                  {pendingQuote.notes && (
                    <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-line">{pendingQuote.notes}</p>
                  )}
                  <QuotationResponse quotationId={pendingQuote.id} />
                </>
              ) : acceptedQuote ? (
                <p className="text-sm">
                  <Badge variant="secondary">{t.quotations.statuses.accepted}</Badge>{" "}
                  {formatMoney(acceptedQuote.amount, locale)}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t.myOrders.quotationPending}
                  {o.estimated_price ? ` (${t.myOrders.estimate}: ${formatMoney(o.estimated_price, locale)})` : ""}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{t.myOrders.files}</CardTitle>
              {o.status !== "cancelled" && (
                <DocumentUploader
                  area="portal"
                  triggerVariant="outline"
                  triggerLabel={t.myOrders.uploadFile}
                  preset={{ orderId: o.id, category: "assignment" }}
                />
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              <div>
                <p className="mb-1 text-sm font-medium">{t.myOrders.deliverables}</p>
                {fileList(teamDocs)}
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">{t.myOrders.myFiles}</p>
                {fileList(myDocs)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.chat.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <OrderChat
                orderId={o.id}
                currentUserId={session.userId}
                initial={chat.messages}
                names={chat.names}
                staffIds={chat.staffIds}
                isStaff={false}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{t.myOrders.payment}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid gap-2 text-sm">
              {(
                [
                  [t.orders.total, o.total],
                  [t.orders.deposit, o.deposit_required],
                  [t.orders.paid, o.amount_paid],
                  [t.orders.remaining, o.remaining],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="tabular-nums">{formatMoney(value, locale)}</dd>
                </div>
              ))}
            </dl>
            {invoice && (
              <p className="text-xs text-muted-foreground">
                {t.invoices.title}: <span dir="ltr">{invoice.invoice_number}</span>
              </p>
            )}
            {canPay ? (
              <div className="grid gap-2">
                <ReceiptPayment
                  orderId={o.id}
                  suggested={depositDue > 0 ? depositDue : remainingPayable}
                  max={remainingPayable}
                />
                {sandboxGatewayEnabled() && (
                  <GatewayCheckout orderId={o.id} amount={depositDue > 0 ? depositDue : remainingPayable} />
                )}
              </div>
            ) : (
              o.status !== "completed" &&
              Number(o.remaining) > 0 && <p className="text-sm text-muted-foreground">{t.myOrders.payNotYet}</p>
            )}
            {payments.length > 0 && (
              <ul className="grid gap-2 border-t pt-3 text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2">
                    <span>
                      {formatMoney(p.amount, locale)}
                      <span className="block text-xs text-muted-foreground">
                        {formatDate(p.paid_at ?? p.created_at, locale)}
                      </span>
                    </span>
                    <PaymentStatusBadge status={p.status} />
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
