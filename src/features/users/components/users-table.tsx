"use client";

import { Plus, UserCheck, UserX, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { fmt, formatDate } from "@/lib/i18n/format";
import type { Role } from "@/lib/auth/permissions";
import type { ActionResult } from "@/lib/actions";
import { assignRoleAction, revokeRoleAction, setUserActiveAction } from "../actions";
import type { UserRow } from "../queries";

export function UsersTable({
  rows,
  currentUserId,
  canManage,
  grantable,
}: {
  rows: UserRow[];
  currentUserId: string;
  canManage: boolean;
  grantable: Role[];
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const grantableSet = new Set<string>(grantable);

  const run = (fn: () => Promise<ActionResult>, success: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        router.refresh();
      } else {
        const errs = t.users.errors as Record<string, string>;
        toast.error(errs[res.error] ?? t.common.errorBody);
      }
    });

  return (
    <Table aria-busy={pending}>
      <TableHeader>
        <TableRow>
          <TableHead>{t.users.name}</TableHead>
          <TableHead>{t.users.roles}</TableHead>
          <TableHead>{t.users.status}</TableHead>
          <TableHead>{t.users.joined}</TableHead>
          {canManage && <TableHead className="text-end">{t.common.actions}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((u) => {
          const isMe = u.id === currentUserId;
          const addable = grantable.filter((r) => !u.roles.includes(r));
          return (
            <TableRow key={u.id}>
              <TableCell>
                <div className="grid gap-0.5">
                  <span className="font-medium">
                    {u.full_name || "—"}
                    {isMe && (
                      <Badge variant="muted" className="ms-2">
                        {t.users.you}
                      </Badge>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground" dir="ltr">
                    {u.email}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((role) => {
                    const label = t.roles[role as Role] ?? role;
                    const removable = canManage && grantableSet.has(role);
                    return (
                      <Badge key={role} variant={role === "student" || role === "researcher" ? "muted" : "secondary"}>
                        {label}
                        {removable && (
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => run(() => revokeRoleAction({ userId: u.id, role }), t.users.roleRemoved)}
                            className="ms-0.5 rounded-sm hover:bg-black/10"
                            aria-label={fmt(t.users.removeRole, { role: label })}
                          >
                            <X className="size-3" />
                          </button>
                        )}
                      </Badge>
                    );
                  })}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={u.is_active ? "secondary" : "destructive"}>
                  {u.is_active ? t.common.active : t.common.inactive}
                </Badge>
                {u.deletion_requested_at && (
                  <Badge variant="destructive" className="ms-1" title={formatDate(u.deletion_requested_at, locale)}>
                    {t.privacy.badge}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {formatDate(u.created_at, locale)}
              </TableCell>
              {canManage && (
                <TableCell>
                  <div className="flex justify-end gap-1">
                    {addable.length > 0 && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="sm" disabled={pending}>
                            <Plus /> {t.users.addRole}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>{t.users.addRole}</DropdownMenuLabel>
                          {addable.map((role) => (
                            <DropdownMenuItem
                              key={role}
                              onSelect={() => run(() => assignRoleAction({ userId: u.id, role }), t.users.roleAdded)}
                            >
                              {t.roles[role]}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    {!isMe && (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={pending}
                        aria-label={u.is_active ? t.users.deactivate : t.users.activate}
                        title={u.is_active ? t.users.deactivate : t.users.activate}
                        onClick={() =>
                          run(() => setUserActiveAction({ userId: u.id, active: !u.is_active }), t.users.statusUpdated)
                        }
                      >
                        {u.is_active ? (
                          <UserX className="text-destructive" />
                        ) : (
                          <UserCheck className="text-secondary" />
                        )}
                      </Button>
                    )}
                  </div>
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
