"use client";

import { Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { PriorityBadge } from "@/components/data/badges";
import { useActionForm } from "@/components/forms/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import { Constants, type Enums } from "@/types/database";
import { deleteTaskAction, rateTaskAction, updateTaskStatusAction } from "../actions";

export type TaskListItem = {
  id: string;
  title: string;
  description?: string | null;
  status: Enums<"task_status">;
  priority: Enums<"order_priority">;
  due_at: string | null;
  assigned_to: string | null;
  assignee_name?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  rating?: number | null;
};

export function TaskList({
  tasks,
  currentUserId,
  canManage,
  showOrder = true,
}: {
  tasks: TaskListItem[];
  currentUserId: string;
  canManage: boolean;
  showOrder?: boolean;
}) {
  const { t, locale } = useI18n();
  const { pending, run } = useActionForm();
  const now = new Date().toISOString();

  return (
    <Table aria-busy={pending}>
      <TableHeader>
        <TableRow>
          <TableHead>{t.tasks.taskTitle}</TableHead>
          {showOrder && <TableHead>{t.tasks.order}</TableHead>}
          <TableHead>{t.tasks.assignedTo}</TableHead>
          <TableHead>{t.tasks.dueAt}</TableHead>
          <TableHead>{t.tasks.priority}</TableHead>
          <TableHead>{t.tasks.status}</TableHead>
          {canManage && <TableHead>{t.tasks.rating}</TableHead>}
          {canManage && <TableHead />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {tasks.map((task) => {
          const canMove = canManage || task.assigned_to === currentUserId;
          const late = task.due_at && task.due_at < now && task.status !== "done" && task.status !== "cancelled";
          return (
            <TableRow
              key={task.id}
              className={task.status === "done" || task.status === "cancelled" ? "opacity-70" : ""}
            >
              <TableCell className="max-w-72">
                <p className="font-medium">{task.title}</p>
                {task.description && <p className="line-clamp-2 text-xs text-muted-foreground">{task.description}</p>}
              </TableCell>
              {showOrder && (
                <TableCell className="font-mono text-xs" dir="ltr">
                  {task.order_id ? (
                    <Link href={`/admin/orders/${task.order_id}`} className="hover:underline">
                      {task.order_number ?? "—"}
                    </Link>
                  ) : (
                    "—"
                  )}
                </TableCell>
              )}
              <TableCell>{task.assignee_name ?? t.orders.unassigned}</TableCell>
              <TableCell className="whitespace-nowrap">
                {formatDate(task.due_at, locale, true)}
                {late && (
                  <Badge variant="destructive" className="ms-2">
                    {t.orders.overdue}
                  </Badge>
                )}
              </TableCell>
              <TableCell>
                <PriorityBadge priority={task.priority} />
              </TableCell>
              <TableCell>
                <NativeSelect
                  aria-label={`${t.tasks.status} — ${task.title}`}
                  value={task.status}
                  disabled={!canMove || pending}
                  className="h-8 w-36 text-xs"
                  onChange={(e) =>
                    run(() => updateTaskStatusAction({ taskId: task.id, status: e.target.value }), {
                      success: t.tasks.updated,
                    })
                  }
                >
                  {Constants.public.Enums.task_status.map((s) => (
                    <option key={s} value={s}>
                      {t.tasks.statuses[s]}
                    </option>
                  ))}
                </NativeSelect>
              </TableCell>
              {canManage && (
                <TableCell>
                  <div className="flex" role="group" aria-label={t.tasks.rating}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={pending || task.status !== "done"}
                        onClick={() =>
                          run(() => rateTaskAction({ taskId: task.id, rating: n }), { success: t.tasks.updated })
                        }
                        aria-label={`${t.tasks.rate} ${n}/5`}
                        aria-pressed={(task.rating ?? 0) >= n}
                        className="p-0.5 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Star
                          className={cn(
                            "size-4",
                            (task.rating ?? 0) >= n ? "fill-accent text-accent" : "text-muted-foreground",
                          )}
                        />
                      </button>
                    ))}
                  </div>
                </TableCell>
              )}
              {canManage && (
                <TableCell className="text-end">
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={pending}
                    aria-label={`${t.ops.delete} — ${task.title}`}
                    onClick={() => run(() => deleteTaskAction(task.id), { success: t.tasks.deleted })}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
