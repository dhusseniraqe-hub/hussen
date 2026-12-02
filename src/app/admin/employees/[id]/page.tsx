import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { EmployeeForm } from "@/features/employees/components/employee-form";
import { getEmployee } from "@/features/employees/queries";
import { assignableStaff } from "@/features/orders/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.employees.editTitle };
}

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/employees/${id}`);
  if (!session.can("employees.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [e, accounts] = await Promise.all([getEmployee(id), assignableStaff()]);
  if (!e) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={e.full_name} description={e.job_title ?? undefined} />
      <Card>
        <CardContent>
          <EmployeeForm
            employeeId={e.id}
            readOnly={!session.can("employees.manage")}
            accounts={accounts}
            initial={{
              fullName: e.full_name,
              jobTitle: e.job_title ?? "",
              phone: e.phone ?? "",
              email: e.email ?? "",
              hireDate: e.hire_date ?? "",
              baseSalary: e.base_salary === null ? "" : String(e.base_salary),
              profileId: e.profile_id ?? "",
              isActive: e.is_active,
              notes: e.notes ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
