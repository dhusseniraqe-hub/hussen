import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { PortalNav } from "@/components/layout/portal-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { SupportLauncherSlot } from "@/features/support/components/support-launcher-slot";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePortalUser("/portal");
  const { t } = await getI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link href="/portal" aria-label={t.portal.title}>
            <Logo name={t.common.appName} />
          </Link>
          <div className="ms-auto flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            <NotificationBell userId={session.userId} allHref="/portal/notifications" />
            <UserMenu
              user={{
                id: session.userId,
                name: session.profile.full_name,
                email: session.email,
                roles: session.roles,
                isStaff: session.isStaff,
              }}
              profileHref="/portal/profile"
              area="portal"
            />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4">
          <PortalNav />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
      <SupportLauncherSlot />
    </div>
  );
}
