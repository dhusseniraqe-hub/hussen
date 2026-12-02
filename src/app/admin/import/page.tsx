import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Importer } from "@/features/import/components/importer";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { ENTITY_DEFS, IMPORT_ENTITIES } from "@/lib/import/entities";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.importer.title };
}

export default async function ImportPage() {
  const session = await requireStaff("/admin/import");
  const { t } = await getI18n();
  if (!session.can("import.run")) return <ForbiddenState />;
  const entities = IMPORT_ENTITIES.filter((e) => session.can(ENTITY_DEFS[e].permission));
  if (entities.length === 0) return <ForbiddenState />;
  return (
    <>
      <PageHeader title={t.importer.title} description={t.importer.subtitle} />
      <Card>
        <CardContent>
          <Importer entities={entities} />
        </CardContent>
      </Card>
    </>
  );
}
