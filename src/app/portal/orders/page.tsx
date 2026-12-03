import { ClipboardList, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { OrderCard } from "@/features/portal/components/order-card";
import { myOrders } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.myOrders.title };
}

export default async function MyOrdersPage() {
  await requirePortalUser("/portal/orders");
  const { t, locale } = await getI18n();
  const orders = await myOrders();
  return (
    <>
      <PageHeader
        title={t.myOrders.title}
        description={t.myOrders.subtitle}
        actions={
          <Button asChild>
            <Link href="/portal/services">
              <Plus /> {t.myOrders.newRequest}
            </Link>
          </Button>
        }
      />
      {orders.length === 0 ? (
        <EmptyState icon={ClipboardList} title={t.myOrders.empty} description={t.myOrders.emptyHint} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {orders.map((o) => (
            <OrderCard key={o.id} o={o} t={t} locale={locale} />
          ))}
        </div>
      )}
    </>
  );
}
