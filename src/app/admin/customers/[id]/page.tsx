import { Archive, ArchiveRestore, ClipboardList, Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatusBadge, PriorityBadge } from "@/components/data/badges";
import { ConfirmAction } from "@/components/data/confirm-action";
import { DetailList } from "@/components/data/detail-list";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setCustomerArchivedAction } from "@/features/customers/actions";
import { PortalLink } from "@/features/customers/components/portal-link";
import { getCustomer } from "@/features/customers/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customers.title };
}

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/customers/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("customers.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getCustomer(id);
  if (!data) notFound();
  const { customer: c, orders, linkedProfile, university, department, totals } = data;
  const pick = (r: { name_ar: string; name_en: string | null } | null) =>
    r ? (locale === "en" && r.name_en) || r.name_ar : null;
  const canMoney = session.can("finance.read") || session.can("orders.write");

  return (
    <div className="grid gap-6">
      <PageHeader
        title={c.full_name}
        description={`${c.customer_number ?? ""}${c.archived_at ? ` · ${t.ops.archived}` : ""}`}
        actions={
          <>
            {session.can("orders.write") && !c.archived_at && (
              <Button asChild>
                <Link href={`/admin/orders/new?customer=${c.id}`}>
                  <Plus /> {t.customers.newOrder}
                </Link>
              </Button>
            )}
            {session.can("customers.write") && (
              <Button asChild variant="outline">
                <Link href={`/admin/customers/${c.id}/edit`}>
                  <Pencil /> {t.ops.edit}
                </Link>
              </Button>
            )}
            {session.can("customers.archive") && (
              <ConfirmAction
                trigger={
                  <Button variant="ghost">
                    {c.archived_at ? <ArchiveRestore /> : <Archive />} {c.archived_at ? t.ops.restore : t.ops.archive}
                  </Button>
                }
                description={c.archived_at ? t.ops.restore : t.ops.confirmArchive}
                confirmLabel={c.archived_at ? t.ops.restore : t.ops.archive}
                action={setCustomerArchivedAction.bind(null, c.id, !c.archived_at)}
                success={t.common.saved}
              />
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t.ops.details}</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: t.customers.phone, value: c.phone && <span dir="ltr">{c.phone}</span> },
                { label: t.customers.whatsapp, value: c.whatsapp && <span dir="ltr">{c.whatsapp}</span> },
                { label: t.customers.email, value: c.email && <span dir="ltr">{c.email}</span> },
                { label: t.customers.city, value: c.city },
                { label: t.customers.university, value: pick(university) },
                { label: t.customers.department, value: pick(department) },
                { label: t.customers.specialization, value: c.specialization },
                {
                  label: t.customers.level,
                  value: c.academic_level
                    ? `${t.academicLevels[c.academic_level]}${c.study_year ? ` · ${c.study_year}` : ""}`
                    : null,
                },
                { label: t.customers.source, value: t.customers.sources[c.source as keyof typeof t.customers.sources] },
                { label: t.ops.created, value: formatDate(c.created_at, locale, true) },
              ]}
            />
          </CardContent>
        </Card>

        <div className="grid h-fit gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t.customers.totals}</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: t.customers.totalOrders, value: formatNumber(totals.count, locale) },
                  ...(canMoney
                    ? [
                        { label: t.customers.totalBilled, value: formatMoney(totals.billed, locale) },
                        { label: t.customers.totalRemaining, value: formatMoney(totals.remaining, locale) },
                      ]
                    : []),
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t.customers.portalAccount}</CardTitle>
            </CardHeader>
            <CardContent>
              <PortalLink customerId={c.id} linked={linkedProfile} canEdit={session.can("customers.write")} />
            </CardContent>
          </Card>
        </div>
      </div>

      {c.internal_notes && (
        <Card className="border-accent/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {t.customers.internalNotes} <Badge variant="accent">{t.customers.internalNotesHint}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm whitespace-pre-line">{c.internal_notes}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t.customers.orders}</CardTitle>
        </CardHeader>
        <CardContent>
          {orders.length === 0 ? (
            <EmptyState icon={ClipboardList} title={t.customers.noOrders} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.orders.number}</TableHead>
                  <TableHead>{t.orders.orderTitle}</TableHead>
                  <TableHead>{t.orders.status}</TableHead>
                  <TableHead>{t.orders.priority}</TableHead>
                  <TableHead>{t.orders.dueDate}</TableHead>
                  {canMoney && <TableHead>{t.orders.remaining}</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                        {o.order_number}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                        {o.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={o.status} />
                    </TableCell>
                    <TableCell>
                      <PriorityBadge priority={o.priority} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(o.due_date, locale)}</TableCell>
                    {canMoney && (
                      <TableCell className="whitespace-nowrap">{formatMoney(o.remaining, locale)}</TableCell>
                    )}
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
