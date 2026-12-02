import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { OrderForm } from "@/features/orders/components/order-form";
import { emptyOrderInput, loadOrderFormData } from "@/features/orders/form-data";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.new };
}

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const session = await requireStaff("/admin/orders/new");
  const { t } = await getI18n();
  if (!session.can("orders.write")) return <ForbiddenState />;

  const customerParam = (await searchParams).customer;
  const customerId = customerParam && /^[0-9a-f-]{36}$/.test(customerParam) ? customerParam : null;
  const [data, customer] = await Promise.all([
    loadOrderFormData(),
    customerId
      ? (await createClient())
          .from("customers")
          .select("id, full_name, customer_number, phone")
          .eq("id", customerId)
          .is("archived_at", null)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.orders.new} />
      <OrderForm
        initial={emptyOrderInput(customer?.id ?? "")}
        initialCustomer={customer}
        services={data.services}
        staff={data.staff}
        canAssign={session.can("orders.assign")}
        depositPercent={data.depositPercent}
      />
    </div>
  );
}
