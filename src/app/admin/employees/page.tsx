import { Plus, UserCog } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listEmployees, staffWorkload } from "@/features/employees/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.employees.title };
}

export default async function EmployeesPage() {
  const session = await requireStaff("/admin/employees");
  const { t, locale } = await getI18n();
  if (!session.can("employees.read")) return <ForbiddenState />;
  const [employees, workload] = await Promise.all([listEmployees(), staffWorkload(30)]);
  const n = (v: number) => formatNumber(v, locale);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t.employees.title}
        description={t.employees.subtitle}
        actions={
          session.can("employees.manage") && (
            <Button asChild>
              <Link href="/admin/employees/new">
                <Plus /> {t.employees.new}
              </Link>
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{t.employees.workload}</CardTitle>
          <CardDescription>{t.employees.workloadHint}</CardDescription>
        </CardHeader>
        <CardContent>
          {workload.length === 0 ? (
            <EmptyState icon={UserCog} title={t.employees.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.employees.name}</TableHead>
                  <TableHead>{t.employees.openOrders}</TableHead>
                  <TableHead>{t.employees.overdueOrders}</TableHead>
                  <TableHead>{t.employees.completedOrders}</TableHead>
                  <TableHead>{t.employees.onTime}</TableHead>
                  <TableHead>{t.employees.openTasks}</TableHead>
                  <TableHead>{t.employees.doneTasks}</TableHead>
                  <TableHead>{t.employees.rating}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {workload.map((w) => (
                  <TableRow key={w.profile_id}>
                    <TableCell className="font-medium">{w.full_name || "—"}</TableCell>
                    <TableCell className="tabular-nums">{n(w.open_orders)}</TableCell>
                    <TableCell>
                      {w.overdue_orders > 0 ? <Badge variant="destructive">{n(w.overdue_orders)}</Badge> : n(0)}
                    </TableCell>
                    <TableCell className="tabular-nums">{n(w.completed_orders)}</TableCell>
                    <TableCell className="tabular-nums">
                      {w.on_time_rate === null ? "—" : `${n(w.on_time_rate)}%`}
                    </TableCell>
                    <TableCell className="tabular-nums">{n(w.open_tasks)}</TableCell>
                    <TableCell className="tabular-nums">{n(w.done_tasks)}</TableCell>
                    <TableCell className="tabular-nums">
                      {w.avg_rating === null ? "—" : `${w.avg_rating} / 5`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.employees.records}</CardTitle>
        </CardHeader>
        <CardContent>
          {employees.length === 0 ? (
            <EmptyState icon={UserCog} title={t.employees.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.employees.name}</TableHead>
                  <TableHead>{t.employees.jobTitle}</TableHead>
                  <TableHead>{t.employees.phone}</TableHead>
                  <TableHead>{t.employees.hireDate}</TableHead>
                  <TableHead>{t.employees.baseSalary}</TableHead>
                  <TableHead>{t.common.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((e) => (
                  <TableRow key={e.id} className={e.is_active ? "" : "opacity-60"}>
                    <TableCell>
                      <Link href={`/admin/employees/${e.id}`} className="font-medium hover:underline">
                        {e.full_name}
                      </Link>
                      {e.profile_id && (
                        <Badge variant="outline" className="ms-2">
                          {t.employees.account}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{e.job_title ?? "—"}</TableCell>
                    <TableCell dir="ltr" className="text-start">
                      {e.phone ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(e.hire_date, locale)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {e.base_salary === null ? "—" : formatMoney(e.base_salary, locale)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={e.is_active ? "secondary" : "muted"}>
                        {e.is_active ? t.common.active : t.common.inactive}
                      </Badge>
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
