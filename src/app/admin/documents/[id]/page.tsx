import { Archive, ArchiveRestore, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScanBadge } from "@/components/data/badges";
import { ConfirmAction } from "@/components/data/confirm-action";
import { DetailList } from "@/components/data/detail-list";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setDocumentArchivedAction } from "@/features/documents/actions";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { getDocument } from "@/features/documents/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatBytes } from "@/lib/files/format";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.documents.title };
}

const DOWNLOADABLE = new Set(["clean", "skipped"]);

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/documents/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("documents.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getDocument(id);
  if (!data) notFound();
  const { doc, versions, order, customer } = data;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={doc.title}
        description={`${t.documents.categories[doc.category]}${doc.archived_at ? ` · ${t.ops.archived}` : ""}`}
        actions={
          <>
            {session.can("documents.write") && !doc.archived_at && (
              <DocumentUploader documentId={doc.id} triggerVariant="outline" />
            )}
            {session.can("documents.delete") && (
              <ConfirmAction
                trigger={
                  <Button variant="ghost">
                    {doc.archived_at ? <ArchiveRestore /> : <Archive />}{" "}
                    {doc.archived_at ? t.ops.restore : t.ops.archive}
                  </Button>
                }
                description={doc.archived_at ? t.ops.restore : t.ops.confirmArchive}
                confirmLabel={doc.archived_at ? t.ops.restore : t.ops.archive}
                action={setDocumentArchivedAction.bind(null, doc.id, !doc.archived_at)}
                success={t.common.saved}
              />
            )}
          </>
        }
      />
      <Card>
        <CardContent>
          <DetailList
            items={[
              { label: t.documents.visibility, value: t.documents.visibilities[doc.visibility] },
              {
                label: t.documents.order,
                value: order ? (
                  <Link href={`/admin/orders/${order.id}`} className="text-secondary hover:underline">
                    <span dir="ltr">{order.order_number}</span> — {order.title}
                  </Link>
                ) : null,
              },
              {
                label: t.documents.customer,
                value: customer ? (
                  <Link href={`/admin/customers/${customer.id}`} className="text-secondary hover:underline">
                    {customer.full_name}
                  </Link>
                ) : null,
              },
              {
                label: t.documents.tags,
                value: doc.tags.length ? (
                  <span className="flex flex-wrap gap-1">
                    {doc.tags.map((tag) => (
                      <Badge key={tag} variant="muted">
                        {tag}
                      </Badge>
                    ))}
                  </span>
                ) : null,
              },
              { label: t.documents.description, value: doc.description, wide: true },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.documents.versions}</CardTitle>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.documents.empty}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.documents.version}</TableHead>
                  <TableHead>{t.documents.file}</TableHead>
                  <TableHead>{t.documents.size}</TableHead>
                  <TableHead>{t.documents.uploadedBy}</TableHead>
                  <TableHead>{t.ops.created}</TableHead>
                  <TableHead>{t.documents.scan}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="tabular-nums">v{v.version}</TableCell>
                    <TableCell className="max-w-64 truncate" dir="auto" title={v.checksum_sha256 ?? undefined}>
                      {v.file_name}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatBytes(Number(v.size_bytes), locale)}</TableCell>
                    <TableCell>{v.uploader_name ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(v.created_at, locale, true)}</TableCell>
                    <TableCell>
                      <ScanBadge status={v.scan_status} />
                    </TableCell>
                    <TableCell className="text-end">
                      {DOWNLOADABLE.has(v.scan_status) ? (
                        <Button asChild size="sm" variant="outline">
                          <a href={`/admin/documents/download/${v.id}`}>
                            <Download /> {t.documents.download}
                          </a>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t.documents.blocked}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
