"use client";

import { LayoutDashboard, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/client";

export type MenuUser = { id: string; name: string; email: string | null; roles: string[]; isStaff: boolean };

export function initials(name: string, fallback = "؟") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export function UserMenu({
  user,
  profileHref,
  area,
}: {
  user: MenuUser;
  profileHref: string;
  area: "admin" | "portal";
}) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={t.common.profile}>
          <Avatar>
            <AvatarFallback>{initials(user.name || user.email || "")}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="grid gap-0.5">
          <span className="truncate">{user.name || user.email}</span>
          {user.email && (
            <span className="truncate text-xs font-normal text-muted-foreground" dir="ltr">
              {user.email}
            </span>
          )}
          <span className="mt-1 flex flex-wrap gap-1">
            {user.roles.map((r) => (
              <span key={r} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal">
                {t.roles[r as keyof typeof t.roles] ?? r}
              </span>
            ))}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={profileHref}>
            <UserRound /> {t.common.profile}
          </Link>
        </DropdownMenuItem>
        {user.isStaff && area === "portal" && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <LayoutDashboard /> {t.portal.adminLink}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action="/auth/signout" method="post">
          <DropdownMenuItem asChild variant="destructive">
            <button type="submit" className="w-full">
              <LogOut className="rtl:-scale-x-100" /> {t.common.signOut}
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
