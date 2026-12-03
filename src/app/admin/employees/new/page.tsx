import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { EmployeeForm } from "@/features/employees/components/employee-form";
import { assignableStaff } from "@/features/orders/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.employees.new };
}

export default async function NewEmployeePage() {
  const session = await requireStaff("/admin/employees/new");
  const { t } = await getI18n();
  if (!session.can("employees.manage")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.employees.new} />
      <Card>
        <CardContent>
          <EmployeeForm accounts={await assignableStaff()} />
        </CardContent>
      </Card>
    </div>
  );
}
