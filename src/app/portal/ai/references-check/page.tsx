import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RefCheckForm } from "@/features/ai/components/refcheck-form";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ai.refcheck.title };
}

export default async function ReferenceCheckPage() {
  const session = await requirePortalUser("/portal/ai/references-check");
  if (!session.can("research.use") && !session.can("ai.use")) notFound();
  const { t } = await getI18n();
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <Link href="/portal/ai">
          <ArrowRight className="ltr:rotate-180" /> {t.ai.title}
        </Link>
      </Button>
      <PageHeader title={t.ai.refcheck.title} description={t.ai.refcheck.subtitle} />
      <Card>
        <CardContent className="pt-6">
          <RefCheckForm />
        </CardContent>
      </Card>
    </div>
  );
}
