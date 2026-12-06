"use client";

import { Menu, Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n/client";
import { SIDEBAR_COOKIE } from "@/lib/navigation/constants";
import { AdminSidebar, SidebarNav } from "./admin-sidebar";
import { CommandPalette } from "./command-palette";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeToggle } from "./theme-toggle";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { SupportDock } from "@/features/support/components/support-dock";
import { SupportInboxButton } from "@/features/support/components/support-inbox-button";
import { UserMenu, type MenuUser } from "./user-menu";

export function AdminShell({
  user,
  permissions,
  initialCollapsed,
  children,
}: {
  user: MenuUser;
  permissions: string[];
  initialCollapsed: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Close the mobile drawer when navigating
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
  }, [pathname]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <div className="flex min-h-dvh">
      <AdminSidebar permissions={permissions} collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-6 print:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t.shell.openMenu}>
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent closeLabel={t.common.close}>
              <div className="flex h-14 items-center gap-2 px-4">
                <LogoMark className="size-7" />
                <SheetTitle className="text-base font-bold text-white">{t.common.appName}</SheetTitle>
              </div>
              <SidebarNav permissions={permissions} onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 max-w-md flex-1 items-center gap-2 rounded-md border bg-card px-3 text-sm text-muted-foreground shadow-xs hover:bg-muted"
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Search className="size-4" aria-hidden />
            <span className="flex-1 truncate text-start">{t.shell.searchPlaceholder}</span>
            <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline" dir="ltr">
              Ctrl K
            </kbd>
          </button>

          <div className="ms-auto flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            {permissions.includes("support.manage") && <SupportInboxButton userId={user.id} />}
            <NotificationBell userId={user.id} allHref="/admin/notifications" />
            <UserMenu user={user} profileHref="/admin/profile" area="admin" />
          </div>
        </header>
        <main id="main" className="flex-1 px-3 py-6 sm:px-6 lg:px-8 print:p-0">
          {children}
        </main>
        {permissions.includes("support.manage") && <SupportDock userId={user.id} />}
      </div>
      <CommandPalette permissions={permissions} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
