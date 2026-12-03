import { Plus, Users } from "lucide-react";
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
import { CUSTOMERS_PAGE_SIZE, listCustomers } from "@/features/customers/queries";
import { loadProfileOptions } from "@/features/profile/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { listParams } from "@/lib/validation/operations";
import { Constants, type Enums } from "@/types/database";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customers.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function CustomersPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/customers");
  const { t, locale } = await getI18n();
  if (!session.can("customers.read")) return <ForbiddenState />;

  const { q, page, one } = listParams(await searchParams);
  const levelParam = one("level");
  const level = (Constants.public.Enums.academic_level as readonly string[]).includes(levelParam)
    ? (levelParam as Enums<"academic_level">)
    : null;
  const uni = /^[0-9a-f-]{36}$/.test(one("university")) ? one("university") : null;
  const archived = one("archived") === "1";

  const [{ rows, total }, options] = await Promise.all([
    listCustomers({ q, level, universityId: uni, archived, page }),
    loadProfileOptions(),
  ]);
  const uniName = new Map(options.universities.map((u) => [u.id, (locale === "en" && u.name_en) || u.name_ar]));

  return (
    <>
      <PageHeader
        title={t.customers.title}
        description={t.customers.subtitle}
        actions={
          session.can("customers.write") && (
            <Button asChild>
              <Link href="/admin/customers/new">
                <Plus /> {t.customers.new}
              </Link>
            </Button>
          )
        }
      />
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar t={t} basePath="/admin/customers" q={q} placeholder={t.customers.searchPlaceholder}>
            <NativeSelect name="level" defaultValue={level ?? ""} aria-label={t.customers.level} className="w-40">
              <option value="">{t.customers.level}</option>
              {Constants.public.Enums.academic_level.map((l) => (
                <option key={l} value={l}>
                  {t.academicLevels[l]}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              name="university"
              defaultValue={uni ?? ""}
              aria-label={t.customers.university}
              className="w-48"
            >
              <option value="">{t.customers.university}</option>
              {options.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {uniName.get(u.id)}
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
              {t.ops.showArchived}
            </label>
          </FilterBar>

          {rows.length === 0 ? (
            <EmptyState
              icon={Users}
              title={t.customers.empty}
              description={q || level || uni ? t.orders.emptyHint : t.customers.emptyHint}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.customers.number}</TableHead>
                  <TableHead>{t.customers.name}</TableHead>
                  <TableHead>{t.customers.phone}</TableHead>
                  <TableHead>{t.customers.university}</TableHead>
                  <TableHead>{t.customers.level}</TableHead>
                  <TableHead>{t.ops.created}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {c.customer_number}
                    </TableCell>
                    <TableCell>
                      <Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">
                        {c.full_name}
                      </Link>
                      {c.profile_id && (
                        <Badge variant="secondary" className="ms-2">
                          {t.customers.portalAccount}
                        </Badge>
                      )}
                      {c.archived_at && (
                        <Badge variant="muted" className="ms-2">
                          {t.ops.archived}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell dir="ltr" className="text-start">
                      {c.phone ?? "—"}
                    </TableCell>
                    <TableCell>{c.university_id ? uniName.get(c.university_id) : "—"}</TableCell>
                    <TableCell>{c.academic_level ? t.academicLevels[c.academic_level] : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(c.created_at, locale)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={CUSTOMERS_PAGE_SIZE}
            basePath="/admin/customers"
            params={{
              q: q || undefined,
              level: level ?? undefined,
              university: uni ?? undefined,
              archived: archived ? "1" : undefined,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
