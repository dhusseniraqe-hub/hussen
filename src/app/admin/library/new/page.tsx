import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { LibraryForm } from "@/features/research/components/library-form";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.library.new };
}

export default async function NewSourcePage() {
  const session = await requireStaff("/admin/library/new");
  const { t } = await getI18n();
  if (!session.can("library.manage")) return <ForbiddenState />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.library.new} />
      <Card>
        <CardContent>
          <LibraryForm readOnly={false} />
        </CardContent>
      </Card>
    </div>
  );
}
