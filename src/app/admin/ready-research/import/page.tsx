import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ReadyResearchImport } from "@/features/ready-research/components/import-panel";
import { aiStatus } from "@/lib/ai";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.import.title };
}

export default async function ImportReadyResearchPage() {
  const session = await requireStaff("/admin/ready-research/import");
  const { t } = await getI18n();
  if (!session.can("services.manage") || !session.can("documents.write")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t.readyResearch.import.title} description={t.readyResearch.import.subtitle} />
      <Card>
        <CardContent>
          <ReadyResearchImport ai={aiStatus()} />
        </CardContent>
      </Card>
    </div>
  );
}
