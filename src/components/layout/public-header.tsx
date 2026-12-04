import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { getSession, homeFor } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

/** Header for public pages outside the landing page (catalogue, details). */
export async function PublicHeader() {
  const [{ t }, session] = await Promise.all([getI18n(), getSession()]);
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="rounded-md">
          <Logo name={t.common.appName} />
        </Link>
        <nav className="ms-4 hidden text-sm sm:block">
          <Link href="/ready-research" className="text-muted-foreground hover:text-foreground">
            {t.readyResearch.title}
          </Link>
        </nav>
        <div className="ms-auto flex items-center gap-1">
          <LocaleSwitcher />
          <ThemeToggle />
          {session ? (
            <Button asChild>
              <Link href={homeFor(session)}>{t.landing.ctaDashboard}</Link>
            </Button>
          ) : (
            <Button asChild variant="ghost">
              <Link href="/login">{t.landing.ctaLogin}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
