import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { CustomerForm } from "@/features/customers/components/customer-form";
import { getCustomer } from "@/features/customers/queries";
import { loadProfileOptions } from "@/features/profile/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customers.editTitle };
}

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/customers/${id}/edit`);
  const { t } = await getI18n();
  if (!session.can("customers.write")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [data, options] = await Promise.all([getCustomer(id), loadProfileOptions()]);
  if (!data) notFound();
  const c = data.customer;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.customers.editTitle} description={`${c.customer_number ?? ""} · ${c.full_name}`} />
      <CustomerForm
        customerId={id}
        options={options}
        initial={{
          fullName: c.full_name,
          phone: c.phone ?? "",
          whatsapp: c.whatsapp ?? "",
          email: c.email ?? "",
          universityId: c.university_id ?? "",
          departmentId: c.department_id ?? "",
          specialization: c.specialization ?? "",
          academicLevel: c.academic_level ?? "",
          studyYear: c.study_year?.toString() ?? "",
          city: c.city ?? "",
          source: c.source as "office",
          internalNotes: c.internal_notes ?? "",
        }}
      />
    </div>
  );
}
