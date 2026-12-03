import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ServiceForm } from "@/features/services/components/service-form";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.services.new };
}

export default async function NewServicePage() {
  const session = await requireStaff("/admin/services/new");
  const { t } = await getI18n();
  if (!session.can("services.manage")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.services.new} />
      <Card>
        <CardContent>
          <ServiceForm />
        </CardContent>
      </Card>
    </div>
  );
}
