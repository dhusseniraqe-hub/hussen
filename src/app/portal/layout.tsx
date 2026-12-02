import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePortalUser("/portal");
  const { t } = await getI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/portal" aria-label={t.portal.title}>
            <Logo name={t.common.appName} />
          </Link>
          <nav className="hidden items-center gap-1 text-sm sm:flex" aria-label={t.portal.title}>
            <Link href="/portal" className="rounded-md px-3 py-1.5 hover:bg-muted">
              {t.portal.title}
            </Link>
            <Link href="/portal/profile" className="rounded-md px-3 py-1.5 hover:bg-muted">
              {t.common.profile}
            </Link>
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            <UserMenu
              user={{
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
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  );
}
