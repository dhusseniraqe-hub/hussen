import { FolderOpen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterBar } from "@/components/data/filter-bar";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { DOCUMENTS_PAGE_SIZE, listDocuments } from "@/features/documents/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { listParams } from "@/lib/validation/operations";
import { Constants, type Enums } from "@/types/database";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.documents.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function DocumentsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/documents");
  const { t, locale } = await getI18n();
  if (!session.can("documents.read")) return <ForbiddenState />;
  const { q, page, one } = listParams(await searchParams);
  const category = (Constants.public.Enums.document_category as readonly string[]).includes(one("category"))
    ? (one("category") as Enums<"document_category">)
    : null;
  const archived = one("archived") === "1";
  const { rows, total } = await listDocuments({ q, category, archived, page });

  return (
    <>
      <PageHeader
        title={t.documents.title}
        description={t.documents.subtitle}
        actions={session.can("documents.write") && <DocumentUploader />}
      />
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar t={t} basePath="/admin/documents" q={q} placeholder={t.documents.searchPlaceholder}>
            <NativeSelect
              name="category"
              defaultValue={category ?? ""}
              aria-label={t.documents.category}
              className="w-44"
            >
              <option value="">{t.common.all}</option>
              {Constants.public.Enums.document_category.map((c) => (
                <option key={c} value={c}>
                  {t.documents.categories[c]}
                </option>
              ))}
            </NativeSelect>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="archived"
                value="1"
                defaultChecked={archived}
                className="size-4 accent-secondary"
              />
              {t.documents.showArchived}
            </label>
          </FilterBar>
          {rows.length === 0 ? (
            <EmptyState icon={FolderOpen} title={t.documents.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.documents.docTitle}</TableHead>
                  <TableHead>{t.documents.category}</TableHead>
                  <TableHead>{t.documents.tags}</TableHead>
                  <TableHead>{t.documents.visibility}</TableHead>
                  <TableHead>{t.documents.version}</TableHead>
                  <TableHead>{t.ops.created}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link href={`/admin/documents/${d.id}`} className="font-medium hover:underline">
                        {d.title}
                      </Link>
                    </TableCell>
                    <TableCell>{t.documents.categories[d.category]}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {d.tags.map((tag) => (
                          <Badge key={tag} variant="muted">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={d.visibility === "customer" ? "secondary" : "outline"}>
                        {t.documents.visibilities[d.visibility]}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{d.current_version || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(d.created_at, locale)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={DOCUMENTS_PAGE_SIZE}
            basePath="/admin/documents"
            params={{ q: q || undefined, category: category ?? undefined, archived: archived ? "1" : undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
