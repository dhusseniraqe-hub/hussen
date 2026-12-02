import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatusBadge, PriorityBadge, ProgressBar } from "@/components/data/badges";
import { ConfirmAction } from "@/components/data/confirm-action";
import { DetailList } from "@/components/data/detail-list";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setOrderArchivedAction } from "@/features/orders/actions";
import { AssignControl, ProgressControl, StatusControl } from "@/features/orders/components/order-controls";
import { OrderItems } from "@/features/orders/components/order-items";
import { assignableStaff, getOrder } from "@/features/orders/queries";
import { TaskFormDialog } from "@/features/tasks/components/task-form";
import { TaskList } from "@/features/tasks/components/task-list";
import { CreateInvoiceDialog } from "@/features/finance/components/create-invoice-dialog";
import { PaymentsTable } from "@/features/finance/components/payments-table";
import { RecordPaymentDialog } from "@/features/finance/components/record-payment-dialog";
import { orderFinance } from "@/features/finance/queries";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { listDocuments } from "@/features/documents/queries";
import { OrderChat } from "@/features/chat/components/order-chat";
import { loadChat } from "@/features/chat/queries";
import { QuotationsCard } from "@/features/quotations/components/quotations-card";
import { defaultDepositPercent } from "@/features/orders/queries";
import { requireStaff } from "@/lib/auth/session";
import { dueState } from "@/lib/i18n/dates";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.title };
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/orders/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("orders.read_all") && !session.can("orders.read_assigned")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const data = await getOrder(id);
  if (!data) notFound(); // RLS: not visible = not found (no IDOR oracle)
  const { order: o, customer, service, items, history, tasks, quotations, profileName } = data;

  const canWrite = session.can("orders.write");
  const isAssignee = o.assigned_to === session.userId;
  const canWork = canWrite || (isAssignee && session.can("orders.read_assigned"));
  const canAssign = session.can("orders.assign");
  const canMoney = session.can("finance.read") || canWrite;
  const staff = canAssign || session.can("tasks.manage") ? await assignableStaff() : [];
  const due = dueState(o.due_date, o.status);
  const canFinance = session.can("finance.read");
  const finance = canFinance ? await orderFinance(o.id) : null;
  const [chat, depositPercent] = await Promise.all([loadChat(o.id), defaultDepositPercent()]);
  const docs = session.can("documents.read")
    ? await listDocuments({ q: "", category: null, archived: false, orderId: o.id, page: 1 })
    : null;
  const paidConfirmed = Number(o.amount_paid);
  const depositDue = Math.max(0, Number(o.deposit_required) - paidConfirmed);
  const serviceName = service ? (locale === "en" && service.name_en) || service.name_ar : null;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={o.title}
        description={`${o.order_number ?? ""}${o.archived_at ? ` · ${t.ops.archived}` : ""}`}
        actions={
          <>
            {canWrite && (
              <Button asChild variant="outline">
                <Link href={`/admin/orders/${o.id}/edit`}>
                  <Pencil /> {t.ops.edit}
                </Link>
              </Button>
            )}
            {canWrite && (
              <ConfirmAction
                trigger={
                  <Button variant="ghost">
                    {o.archived_at ? <ArchiveRestore /> : <Archive />} {o.archived_at ? t.ops.restore : t.ops.archive}
                  </Button>
                }
                description={o.archived_at ? t.ops.restore : t.ops.confirmArchive}
                confirmLabel={o.archived_at ? t.ops.restore : t.ops.archive}
                action={setOrderArchivedAction.bind(null, o.id, !o.archived_at)}
                success={t.common.saved}
              />
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <OrderStatusBadge status={o.status} />
        <PriorityBadge priority={o.priority} />
        <ProgressBar value={o.progress} label={t.orders.progress} />
        {due === "overdue" && <Badge variant="destructive">{t.orders.overdue}</Badge>}
        {due === "today" && <Badge variant="accent">{t.orders.dueToday}</Badge>}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="grid h-fit gap-6 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t.ops.details}</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  {
                    label: t.orders.customer,
                    value: customer ? (
                      <Link href={`/admin/customers/${customer.id}`} className="text-secondary hover:underline">
                        {customer.full_name}
                      </Link>
                    ) : null,
                  },
                  { label: t.orders.service, value: serviceName },
                  { label: t.orders.level, value: o.academic_level ? t.academicLevels[o.academic_level] : null },
                  { label: t.orders.pages, value: o.pages },
                  { label: t.orders.language, value: o.language ? t.orders.languages[o.language as "ar"] : null },
                  { label: t.orders.orderDate, value: formatDate(o.order_date, locale) },
                  { label: t.orders.dueDate, value: formatDate(o.due_date, locale) },
                  { label: t.orders.assignedTo, value: profileName(o.assigned_to) ?? t.orders.unassigned },
                  { label: t.orders.details, value: o.details, wide: true },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.orders.items}</CardTitle>
            </CardHeader>
            <CardContent>
              <OrderItems orderId={o.id} items={items} price={Number(o.price)} canEdit={canWrite} />
            </CardContent>
          </Card>

          {(canWrite || session.can("orders.read_all")) && (
            <Card>
              <CardHeader>
                <CardTitle>{t.quotations.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <QuotationsCard
                  orderId={o.id}
                  quotations={quotations}
                  canWrite={canWrite && o.status !== "cancelled" && o.status !== "completed"}
                  suggestedAmount={Number(o.price)}
                  estimate={o.estimated_price === null ? null : Number(o.estimated_price)}
                  depositPercent={depositPercent}
                  hasPortalAccount={Boolean(customer?.profile_id)}
                />
              </CardContent>
            </Card>
          )}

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
                isStaff
              />
            </CardContent>
          </Card>

          {finance && (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>{t.invoices.payments}</CardTitle>
                <div className="flex flex-wrap gap-2">
                  {finance.invoice ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admin/invoices/${finance.invoice.id}`}>
                        {t.invoices.viewInvoice} <span dir="ltr">{finance.invoice.invoice_number}</span>
                      </Link>
                    </Button>
                  ) : (
                    session.can("finance.write") && o.status !== "cancelled" && <CreateInvoiceDialog orderId={o.id} />
                  )}
                  {session.can("finance.write") && o.status !== "cancelled" && (
                    <RecordPaymentDialog
                      orderId={o.id}
                      remaining={Number(o.remaining)}
                      depositDue={depositDue}
                      canConfirm={session.can("payments.confirm")}
                    />
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {finance.payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.payments.empty}</p>
                ) : (
                  <PaymentsTable
                    canAttach={session.can("finance.write") && session.can("documents.write")}
                    payments={finance.payments}
                    canConfirm={session.can("payments.confirm")}
                    canWrite={session.can("finance.write")}
                  />
                )}
              </CardContent>
            </Card>
          )}

          {docs && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>{t.documents.title}</CardTitle>
                {session.can("documents.write") && (
                  <DocumentUploader
                    triggerVariant="outline"
                    preset={{ orderId: o.id, customerId: o.customer_id, category: "deliverable" }}
                  />
                )}
              </CardHeader>
              <CardContent>
                {docs.rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.documents.empty}</p>
                ) : (
                  <ul className="divide-y">
                    {docs.rows.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <Link href={`/admin/documents/${d.id}`} className="font-medium hover:underline">
                          {d.title}
                        </Link>
                        <span className="flex items-center gap-2 text-xs text-muted-foreground">
                          {t.documents.categories[d.category]} · v{d.current_version}
                          <Badge variant={d.visibility === "customer" ? "secondary" : "outline"}>
                            {t.documents.visibilities[d.visibility]}
                          </Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{t.orders.tasks}</CardTitle>
              {session.can("tasks.manage") && <TaskFormDialog staff={staff} orderId={o.id} triggerVariant="outline" />}
            </CardHeader>
            <CardContent>
              {tasks.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.tasks.empty}</p>
              ) : (
                <TaskList
                  tasks={tasks.map((task) => ({ ...task, assignee_name: profileName(task.assigned_to) }))}
                  currentUserId={session.userId}
                  canManage={session.can("tasks.manage")}
                  showOrder={false}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid h-fit gap-6">
          {canWork && (
            <Card>
              <CardHeader>
                <CardTitle>{t.orders.changeStatus}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-6">
                <StatusControl key={o.status} orderId={o.id} status={o.status} />
                <ProgressControl key={`p-${o.progress}`} orderId={o.id} progress={o.progress} />
                {canAssign && (
                  <AssignControl key={`a-${o.assigned_to}`} orderId={o.id} assignedTo={o.assigned_to} staff={staff} />
                )}
              </CardContent>
            </Card>
          )}

          {canMoney && (
            <Card>
              <CardHeader>
                <CardTitle>{t.orders.financials}</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-2 text-sm">
                  {[
                    [t.orders.price, o.price],
                    [t.orders.discount, o.discount],
                    [t.orders.total, o.total],
                    [t.orders.deposit, o.deposit_required],
                    [t.orders.paid, o.amount_paid],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums">{formatMoney(value as number, locale)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 border-t pt-2 font-semibold">
                    <dt>{t.orders.remaining}</dt>
                    <dd className="tabular-nums">{formatMoney(o.remaining, locale)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t.orders.history}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative grid gap-4 border-s ps-5">
                {history.map((h) => (
                  <li key={h.id} className="relative">
                    <span
                      className="absolute -start-[1.6rem] top-1 size-2.5 rounded-full bg-secondary ring-4 ring-card"
                      aria-hidden
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderStatusBadge status={h.to_status} />
                      <span className="text-xs text-muted-foreground">{formatDate(h.changed_at, locale, true)}</span>
                    </div>
                    {h.changed_by && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.orders.by} {profileName(h.changed_by)}
                      </p>
                    )}
                    {h.note && <p className="mt-1 text-sm whitespace-pre-line">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
