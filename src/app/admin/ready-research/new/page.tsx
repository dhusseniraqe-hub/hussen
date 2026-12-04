import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ReadyResearchForm } from "@/features/ready-research/components/item-form";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.new };
}

export default async function NewReadyResearchPage() {
  const session = await requireStaff("/admin/ready-research/new");
  const { t } = await getI18n();
  if (!session.can("services.manage")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.readyResearch.new} />
      <Card>
        <CardContent>
          <ReadyResearchForm />
        </CardContent>
      </Card>
    </div>
  );
}
