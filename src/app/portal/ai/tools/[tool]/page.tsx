import { ArrowRight, Unplug } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ToolForm } from "@/features/ai/components/tool-form";
import { aiOverview } from "@/features/ai/queries";
import { myProjects } from "@/features/research/queries";
import { isAIToolId } from "@/lib/ai/tool-defs";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const { t } = await getI18n();
  const { tool } = await params;
  return { title: isAIToolId(tool) ? t.ai.tools[tool].title : t.ai.title };
}

export default async function AIToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (!isAIToolId(tool)) notFound();
  const session = await requirePortalUser(`/portal/ai/tools/${tool}`);
  if (!session.can("ai.use")) notFound();
  const { t, locale } = await getI18n();
  const [{ status, quota }, projects] = await Promise.all([
    aiOverview(),
    tool === "literature_review" ? myProjects() : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <Link href="/portal/ai">
          <ArrowRight className="ltr:rotate-180" /> {t.ai.title}
        </Link>
      </Button>
      <PageHeader
        title={t.ai.tools[tool].title}
        description={t.ai.tools[tool].body}
        actions={
          <span className="text-xs text-muted-foreground">
            {fmt(t.ai.usageOf, { used: quota.used, limit: quota.limit })}
          </span>
        }
      />
      {status === "disabled" ? (
        <Alert variant="warning">
          <Unplug />
          <AlertTitle>{t.ai.disabledTitle}</AlertTitle>
          <AlertDescription>{t.ai.disabledBody}</AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <ToolForm
              tool={tool}
              projects={projects.map((p) => ({ id: p.id, title: p.title }))}
              defaultLanguage={locale === "en" ? "en" : "ar"}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
