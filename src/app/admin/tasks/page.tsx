import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { assignableStaff } from "@/features/orders/queries";
import { TaskFormDialog } from "@/features/tasks/components/task-form";
import { TaskList } from "@/features/tasks/components/task-list";
import { listTasks, openOrderOptions, TASKS_PAGE_SIZE } from "@/features/tasks/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { listParams } from "@/lib/validation/operations";
import { Constants, type Enums } from "@/types/database";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.tasks.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function TasksPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/tasks");
  const { t } = await getI18n();
  if (!session.can("dashboard.view")) return <ForbiddenState />;

  const { page, one } = listParams(await searchParams);
  const canAll = session.can("tasks.read_all");
  const scope = canAll && one("scope") === "all" ? "all" : "mine";
  const statusParam = one("status");
  const status: Enums<"task_status"> | "open" | null =
    statusParam === "any"
      ? null
      : (Constants.public.Enums.task_status as readonly string[]).includes(statusParam)
        ? (statusParam as Enums<"task_status">)
        : "open";
  const canManage = session.can("tasks.manage");

  const [{ rows, total }, staff, orders] = await Promise.all([
    listTasks({ scope, status, userId: session.userId, page }),
    canManage ? assignableStaff() : Promise.resolve([]),
    canManage ? openOrderOptions() : Promise.resolve([]),
  ]);

  const tab = (s: string, label: string) => {
    const sp = new URLSearchParams({ scope: s, ...(statusParam ? { status: statusParam } : {}) });
    const active = scope === s;
    return (
      <Button key={s} asChild size="sm" variant="ghost" className={cn(active && "bg-background shadow-xs")}>
        <Link href={`/admin/tasks?${sp}`} aria-current={active ? "true" : undefined}>
          {label}
        </Link>
      </Button>
    );
  };
  const statusLink = (s: string, label: string) => {
    const active = (statusParam || "open") === s;
    return (
      <Link
        key={s}
        href={`/admin/tasks?${new URLSearchParams({ scope, status: s })}`}
        aria-current={active ? "true" : undefined}
        className={cn(
          "rounded-full border px-3 py-1 text-xs",
          active ? "border-secondary bg-secondary/10 text-secondary" : "hover:bg-muted",
        )}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <PageHeader
        title={t.tasks.title}
        description={t.tasks.subtitle}
        actions={canManage && <TaskFormDialog staff={staff} orders={orders} />}
      />
      <Card>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {canAll && (
              <div className="flex gap-1 rounded-md bg-muted p-1" role="group">
                {tab("mine", t.tasks.mine)}
                {tab("all", t.tasks.all)}
              </div>
            )}
            <nav className="flex flex-wrap gap-2" aria-label={t.tasks.status}>
              {statusLink("open", t.tasks.open)}
              {Constants.public.Enums.task_status.map((s) => statusLink(s, t.tasks.statuses[s]))}
              {statusLink("any", t.common.all)}
            </nav>
          </div>
          {rows.length === 0 ? (
            <EmptyState icon={ListChecks} title={t.tasks.empty} />
          ) : (
            <TaskList tasks={rows} currentUserId={session.userId} canManage={canManage} />
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={TASKS_PAGE_SIZE}
            basePath="/admin/tasks"
            params={{ scope, status: statusParam || undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
