import { ArrowRight, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DisableAIButton, EnableAIDialog } from "@/features/ai/components/doc-ai-controls";
import { myAIDocuments } from "@/features/ai/queries";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { requirePortalUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ai.docs.title };
}

export default async function AIDocumentsPage() {
  const session = await requirePortalUser("/portal/ai/documents");
  if (!session.can("ai.use")) notFound();
  const { t, locale } = await getI18n();
  const docs = await myAIDocuments(session.userId);
  const errs = t.ai.docs.errors as Record<string, string>;
  const uploader = (
    <DocumentUploader
      area="portal"
      preset={{ category: "research", visibility: "customer" }}
      triggerLabel={t.ai.docs.upload}
    />
  );

  return (
    <div className="grid gap-4">
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <Link href="/portal/ai">
          <ArrowRight className="ltr:rotate-180" /> {t.ai.title}
        </Link>
      </Button>
      <PageHeader title={t.ai.docs.title} description={t.ai.docs.subtitle} actions={uploader} />
      {docs.length === 0 ? (
        <EmptyState icon={FileText} title={t.ai.docs.empty} description={t.ai.docs.emptyHint} action={uploader} />
      ) : (
        <ul className="grid gap-3">
          {docs.map((d) => (
            <li key={d.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center gap-3 pt-6">
                  <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate font-medium">
                      <bdi>{d.title}</bdi>
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>{d.current?.file_name ?? ""}</bdi> · {formatDate(d.created_at, locale)}
                    </span>
                    {d.ai_status === "failed" && d.ai_error && (
                      <span className="text-xs text-destructive">{errs[d.ai_error] ?? errs.processing}</span>
                    )}
                  </div>
                  {!d.extractable ? (
                    <Badge variant="muted">{t.ai.docs.notPdf}</Badge>
                  ) : (
                    <>
                      <Badge
                        variant={
                          d.ai_status === "ready" ? "secondary" : d.ai_status === "failed" ? "destructive" : "muted"
                        }
                      >
                        {t.ai.docs.status[d.ai_status as keyof typeof t.ai.docs.status]}
                      </Badge>
                      {d.ai_status === "ready" && d.ai_processing_consent ? (
                        <>
                          <Button asChild size="sm">
                            <Link href={`/portal/ai/documents/${d.id}`}>{t.ai.docs.ask}</Link>
                          </Button>
                          <DisableAIButton documentId={d.id} />
                        </>
                      ) : (
                        <>
                          <EnableAIDialog documentId={d.id} retry={d.ai_status === "failed"} />
                          {d.ai_processing_consent && <DisableAIButton documentId={d.id} />}
                        </>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
