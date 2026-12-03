"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { isActive, visibleNav, type NavItem } from "@/lib/navigation/admin-nav";
import { cn } from "@/lib/utils";

export function SidebarNav({
  permissions,
  collapsed = false,
  onNavigate,
}: {
  permissions: string[];
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { t, dir } = useI18n();
  const pathname = usePathname();
  const groups = visibleNav(permissions);

  const renderItem = (item: NavItem) => {
    const label = t.nav[item.key];
    const Icon = item.icon;
    const active = isActive(pathname, item.href);
    const base = cn(
      "group flex h-9 items-center gap-3 rounded-md px-2.5 text-sm transition-colors",
      collapsed && "justify-center px-0",
    );

    const content = item.phase ? (
      <span
        aria-disabled="true"
        className={cn(base, "cursor-not-allowed text-sidebar-foreground/45")}
        title={`${label} — ${fmt(t.common.phase, { n: item.phase })}`}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        {!collapsed && (
          <>
            <span className="flex-1 truncate">{label}</span>
            <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px] text-sidebar-foreground/70">
              {fmt(t.common.phase, { n: item.phase })}
            </span>
          </>
        )}
        {collapsed && <span className="sr-only">{label}</span>}
      </span>
    ) : (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          base,
          active
            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
            : "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className={cn("size-4 shrink-0", active && "text-sidebar-primary")} aria-hidden />
        {collapsed ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
      </Link>
    );

    if (!collapsed) return <li key={item.key}>{content}</li>;
    return (
      <li key={item.key}>
        <Tooltip>
          <TooltipTrigger asChild>{content}</TooltipTrigger>
          <TooltipContent side={dir === "rtl" ? "left" : "right"}>
            {label}
            {item.phase ? ` — ${fmt(t.common.phase, { n: item.phase })}` : ""}
          </TooltipContent>
        </Tooltip>
      </li>
    );
  };

  return (
    <nav aria-label={t.shell.adminTitle} className="flex-1 overflow-y-auto px-3 py-2">
      {groups.map((group) => (
        <div key={group.key} className="mb-4">
          {!collapsed && (
            <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wide text-sidebar-foreground/50 uppercase">
              {t.nav.groups[group.key]}
            </p>
          )}
          <ul className="grid gap-0.5">{group.items.map(renderItem)}</ul>
        </div>
      ))}
    </nav>
  );
}

export function AdminSidebar({
  permissions,
  collapsed,
  onToggle,
}: {
  permissions: string[];
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex print:hidden",
        collapsed ? "w-[68px]" : "w-64",
      )}
    >
      <div className={cn("flex h-14 items-center gap-2 px-4", collapsed && "justify-center px-0")}>
        <LogoMark className="size-7" />
        {!collapsed && <span className="text-base font-bold text-white">{t.common.appName}</span>}
      </div>
      <SidebarNav permissions={permissions} collapsed={collapsed} />
      <div className="border-t border-sidebar-border p-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? t.shell.expand : t.shell.collapse}
          aria-expanded={!collapsed}
          className={cn(
            "flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            collapsed && "justify-center px-0",
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 rtl:-scale-x-100" aria-hidden />
          ) : (
            <PanelLeftClose className="size-4 rtl:-scale-x-100" aria-hidden />
          )}
          {!collapsed && <span>{t.shell.collapse}</span>}
        </button>
      </div>
    </aside>
  );
}
