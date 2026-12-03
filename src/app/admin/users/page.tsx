import { Info, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { UsersTable } from "@/features/users/components/users-table";
import { listUsers, USERS_PAGE_SIZE } from "@/features/users/queries";
import { grantableRoles } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.users.title };
}

type Params = { q?: string; filter?: string; page?: string };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireStaff("/admin/users");
  const { t } = await getI18n();
  if (!session.can("users.read")) return <ForbiddenState />;

  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const filter = sp.filter === "staff" || sp.filter === "portal" || sp.filter === "deletion" ? sp.filter : "all";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const { rows, total } = await listUsers({ q, filter, page });
  const canManage = session.can("users.manage");

  const filters = [
    { key: "all", label: t.common.all },
    { key: "staff", label: t.users.filterStaff },
    { key: "portal", label: t.users.filterPortal },
    { key: "deletion", label: t.privacy.badge },
  ] as const;

  return (
    <>
      <PageHeader title={t.users.title} description={t.users.subtitle} />
      {canManage && (
        <Alert className="mb-4">
          <Info />
          <AlertDescription>{t.users.staffHint}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <form className="relative min-w-60 flex-1" role="search">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                name="q"
                defaultValue={q}
                placeholder={t.users.searchPlaceholder}
                className="ps-9"
                aria-label={t.common.search}
              />
              {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
            </form>
            <div className="flex gap-1 rounded-md bg-muted p-1" role="group">
              {filters.map((f) => (
                <Button
                  key={f.key}
                  asChild
                  size="sm"
                  variant="ghost"
                  className={cn(filter === f.key && "bg-background shadow-xs")}
                >
                  <Link
                    href={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(f.key !== "all" ? { filter: f.key } : {}) })}`}
                    aria-current={filter === f.key ? "true" : undefined}
                  >
                    {f.label}
                  </Link>
                </Button>
              ))}
            </div>
          </div>
          {rows.length === 0 ? (
            <EmptyState icon={Users} title={t.users.empty} />
          ) : (
            <UsersTable
              rows={rows}
              currentUserId={session.userId}
              canManage={canManage}
              grantable={grantableRoles(session.roles, session.permissions)}
            />
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={USERS_PAGE_SIZE}
            basePath="/admin/users"
            params={{ q: q || undefined, filter: filter !== "all" ? filter : undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
