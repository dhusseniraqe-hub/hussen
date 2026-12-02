import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { OrderForm } from "@/features/orders/components/order-form";
import { loadOrderFormData, orderToInput } from "@/features/orders/form-data";
import { getOrder } from "@/features/orders/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.editTitle };
}

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/orders/${id}/edit`);
  const { t } = await getI18n();
  if (!session.can("orders.write")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [order, data] = await Promise.all([getOrder(id), loadOrderFormData()]);
  if (!order) notFound();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.orders.editTitle} description={order.order.order_number ?? ""} />
      <OrderForm
        orderId={id}
        initial={orderToInput(order.order)}
        initialCustomer={order.customer}
        services={data.services}
        staff={data.staff}
        canAssign={session.can("orders.assign")}
        depositPercent={data.depositPercent}
      />
    </div>
  );
}
