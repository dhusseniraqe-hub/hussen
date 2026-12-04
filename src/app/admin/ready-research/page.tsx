import { BookCopy, FileUp, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listReadyResearchAdmin } from "@/features/ready-research/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.title };
}

export default async function ReadyResearchAdminPage() {
  const session = await requireStaff("/admin/ready-research");
  const { t, locale } = await getI18n();
  if (!session.can("services.read")) return <ForbiddenState />;
  const items = await listReadyResearchAdmin();
  const rr = t.readyResearch;

  return (
    <>
      <PageHeader
        title={rr.title}
        description={rr.adminSubtitle}
        actions={
          session.can("services.manage") && (
            <div className="flex flex-wrap gap-2">
              {session.can("documents.write") && (
                <Button asChild>
                  <Link href="/admin/ready-research/import">
                    <FileUp /> {rr.import.button}
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link href="/admin/ready-research/new">
                  <Plus /> {rr.new}
                </Link>
              </Button>
            </div>
          )
        }
      />
      <Card>
        <CardContent>
          {items.length === 0 ? (
            <EmptyState icon={BookCopy} title={rr.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{rr.fields.title}</TableHead>
                  <TableHead>{rr.fields.field}</TableHead>
                  <TableHead>{rr.fields.pages}</TableHead>
                  <TableHead>{rr.price}</TableHead>
                  <TableHead>{rr.sales}</TableHead>
                  <TableHead>{rr.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link href={`/admin/ready-research/${r.id}`} className="font-medium hover:underline">
                        {r.title}
                      </Link>
                    </TableCell>
                    <TableCell>{r.field ?? "—"}</TableCell>
                    <TableCell>{r.pages ? formatNumber(r.pages, locale) : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {r.price == null ? "—" : formatMoney(r.price, locale)}
                    </TableCell>
                    <TableCell>{formatNumber(r.sales, locale)}</TableCell>
                    <TableCell className="flex flex-wrap gap-1">
                      <Badge variant={r.is_published ? "secondary" : "muted"}>
                        {r.is_published ? rr.published : rr.draft}
                      </Badge>
                      {!r.document_id && <Badge variant="outline">{rr.uploadFile}</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
