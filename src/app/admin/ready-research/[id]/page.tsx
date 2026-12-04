import { Download, FileText } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PublishToggle, ReadyResearchFileUpload } from "@/features/ready-research/components/admin-controls";
import { ReadyResearchForm } from "@/features/ready-research/components/item-form";
import { getReadyResearchAdmin } from "@/features/ready-research/queries";
import { requireStaff } from "@/lib/auth/session";
import { fmt, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.title };
}

export default async function ReadyResearchAdminItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/ready-research/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("services.manage")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getReadyResearchAdmin(id);
  if (!data) notFound();
  const { item, file, sales } = data;
  const rr = t.readyResearch;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={item.title}
        description={fmt(rr.salesN, { n: formatNumber(sales, locale) })}
        actions={
          <Badge variant={item.is_published ? "secondary" : "muted"}>
            {item.is_published ? rr.published : rr.draft}
          </Badge>
        }
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{rr.details}</CardTitle>
          </CardHeader>
          <CardContent>
            <ReadyResearchForm
              itemId={item.id}
              initial={{
                title: item.title,
                field: item.field ?? "",
                academicLevel: item.academic_level ?? "",
                language: item.language as "ar",
                pages: item.pages?.toString() ?? "",
                summary: item.summary,
                tableOfContents: item.table_of_contents ?? "",
                price: String(item.price),
              }}
            />
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{rr.file}</CardTitle>
            <CardDescription>{rr.fileHint}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {file ? (
              <div className="flex items-center gap-2 text-sm">
                <FileText className="size-4 shrink-0 text-secondary" aria-hidden />
                <span className="truncate" dir="ltr">
                  {file.file_name}
                </span>
                <Badge variant="outline">{t.documents.scanStatuses[file.scan_status]}</Badge>
              </div>
            ) : (
              <Alert variant="warning">
                <AlertDescription>{rr.fileMissing}</AlertDescription>
              </Alert>
            )}
            <div className="flex flex-wrap gap-2">
              <ReadyResearchFileUpload itemId={item.id} documentId={item.document_id} title={item.title} />
              {file && (
                <Button asChild variant="ghost" size="sm">
                  <a href={`/admin/documents/download/${file.version_id}`}>
                    <Download /> {rr.downloadFile}
                  </a>
                </Button>
              )}
            </div>
            <PublishToggle itemId={item.id} published={item.is_published} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
