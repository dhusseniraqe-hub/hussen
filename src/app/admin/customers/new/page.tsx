import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { CustomerForm } from "@/features/customers/components/customer-form";
import { loadProfileOptions } from "@/features/profile/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customers.new };
}

export default async function NewCustomerPage() {
  const session = await requireStaff("/admin/customers/new");
  const { t } = await getI18n();
  if (!session.can("customers.write")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.customers.new} />
      <CustomerForm options={await loadProfileOptions()} />
    </div>
  );
}
