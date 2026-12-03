import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.audit.title };
}

const PAGE_SIZE = 50;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; table?: string }>;
}) {
  const session = await requireStaff("/admin/audit");
  const { t, locale } = await getI18n();
  if (!session.can("audit.read")) return <ForbiddenState />;

  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const table = sp.table && /^[a-z_]{2,60}$/.test(sp.table) ? sp.table : undefined;
  const supabase = await createClient();

  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, table_name, record_id, changed_fields, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (table) query = query.eq("table_name", table);
  const { data: logs, count, error } = await query;
  if (error) throw new Error("audit_query_failed");

  const actorIds = [...new Set((logs ?? []).map((l) => l.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string; email: string | null }[] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.full_name || a.email || a.id]));
  const actionLabel = t.audit.actions as Record<string, string>;

  return (
    <>
      <PageHeader title={t.audit.title} description={t.audit.subtitle} />
      <Card>
        <CardContent>
          {!logs || logs.length === 0 ? (
            <EmptyState icon={ScrollText} title={t.audit.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.audit.time}</TableHead>
                  <TableHead>{t.audit.actor}</TableHead>
                  <TableHead>{t.audit.action}</TableHead>
                  <TableHead>{t.audit.table}</TableHead>
                  <TableHead>{t.audit.record}</TableHead>
                  <TableHead>{t.audit.changes}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(log.created_at, locale, true)}
                    </TableCell>
                    <TableCell>{log.actor_id ? (actorName.get(log.actor_id) ?? "—") : t.audit.system}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          log.action === "DELETE" ? "destructive" : log.action === "INSERT" ? "secondary" : "outline"
                        }
                      >
                        {actionLabel[log.action] ?? log.action}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <a
                        href={`/admin/audit?table=${log.table_name}`}
                        className="font-mono text-xs hover:underline"
                        dir="ltr"
                      >
                        {log.table_name}
                      </a>
                    </TableCell>
                    <TableCell className="max-w-40 truncate font-mono text-xs" dir="ltr" title={log.record_id ?? ""}>
                      {log.record_id?.slice(0, 8) ?? "—"}
                    </TableCell>
                    <TableCell className="max-w-64 truncate font-mono text-xs" dir="ltr">
                      {(log.changed_fields ?? []).join(", ") || "—"}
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
            pageSize={PAGE_SIZE}
            basePath="/admin/audit"
            params={{ table }}
          />
        </CardContent>
      </Card>
    </>
  );
}
