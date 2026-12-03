import { BookOpen, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterBar } from "@/components/data/filter-bar";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { sanitizeSearch } from "@/features/users/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { listParams } from "@/lib/validation/operations";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.library.title };
}

const PAGE = 25;
type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function LibraryPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/library");
  const { t } = await getI18n();
  if (!session.can("library.read")) return <ForbiddenState />;
  const { q, page, one } = listParams(await searchParams);
  const visibility = one("visibility") === "internal" || one("visibility") === "public" ? one("visibility") : "";
  const supabase = await createClient();
  let query = supabase
    .from("research_sources")
    .select("id, title, authors, year, journal, doi, visibility, source_type, tags", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  const term = sanitizeSearch(q);
  if (term) query = query.or(`title.ilike.%${term}%,doi.ilike.%${term.toLowerCase()}%`);
  if (visibility) query = query.eq("visibility", visibility as "internal");
  const { data, count } = await query;
  const rows = data ?? [];
  const canManage = session.can("library.manage");

  return (
    <>
      <PageHeader
        title={t.library.title}
        description={t.library.subtitle}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/admin/research">
                <Search /> {t.library.search}
              </Link>
            </Button>
            {canManage && (
              <Button asChild>
                <Link href="/admin/library/new">
                  <Plus /> {t.library.new}
                </Link>
              </Button>
            )}
          </>
        }
      />
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar t={t} basePath="/admin/library" q={q} placeholder={t.library.searchPlaceholder}>
            <NativeSelect
              name="visibility"
              defaultValue={visibility}
              aria-label={t.library.visibility}
              className="w-44"
            >
              <option value="">{t.common.all}</option>
              <option value="internal">{t.library.visibilities.internal}</option>
              <option value="public">{t.library.visibilities.public}</option>
            </NativeSelect>
          </FilterBar>
          {rows.length === 0 ? (
            <EmptyState icon={BookOpen} title={t.library.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.library.sourceTitle}</TableHead>
                  <TableHead>{t.library.year}</TableHead>
                  <TableHead>{t.library.journal}</TableHead>
                  <TableHead>{t.library.doi}</TableHead>
                  <TableHead>{t.library.visibility}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-96">
                      <Link href={`/admin/library/${r.id}`} className="font-medium hover:underline" dir="auto">
                        {r.title}
                      </Link>
                      <span className="ms-2 inline-flex gap-1">
                        {r.tags.slice(0, 3).map((tag) => (
                          <Badge key={tag} variant="muted">
                            {tag}
                          </Badge>
                        ))}
                      </span>
                    </TableCell>
                    <TableCell>{r.year ?? "—"}</TableCell>
                    <TableCell dir="auto">{r.journal ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {r.doi ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.visibility === "public" ? "secondary" : "outline"}>
                        {t.library.visibilities[r.visibility]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Pagination
            t={t}
            page={page}
            total={count ?? 0}
            pageSize={PAGE}
            basePath="/admin/library"
            params={{ q: q || undefined, visibility: visibility || undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
