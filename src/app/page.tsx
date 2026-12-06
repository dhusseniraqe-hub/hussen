import { BadgeCheck, BookOpenCheck, LockKeyhole, Radar } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadyResearchCard } from "@/features/ready-research/components/item-card";
import { ContactCard } from "@/features/support/components/contact-channels";
import { SupportLauncherSlot } from "@/features/support/components/support-launcher-slot";
import { loadContactChannels } from "@/features/support/queries";
import { getSession, homeFor } from "@/lib/auth/session";
import { fmt, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

const FEATURE_ICONS = [Radar, BookOpenCheck, LockKeyhole, BadgeCheck];

async function loadCatalog() {
  try {
    const supabase = await createClient();
    // Public page: never let a slow/unavailable backend block rendering (postgrest-js retries GETs).
    const signal = AbortSignal.timeout(2500);
    const [services, plans, ready] = await Promise.all([
      supabase
        .from("services")
        .select("id, name_ar, name_en, description_ar, description_en, base_price, pricing_unit")
        .eq("is_public", true)
        .eq("is_active", true)
        .order("sort_order")
        .limit(8)
        .abortSignal(signal),
      supabase
        .from("subscription_plans")
        .select("id, code, name_ar, name_en, price_monthly, ai_requests_monthly")
        .eq("is_active", true)
        .order("sort_order")
        .abortSignal(signal),
      supabase
        .from("ready_research")
        .select("id, title, field, academic_level, language, pages, summary, price")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(3)
        .abortSignal(signal),
    ]);
    return { services: services.data ?? [], plans: plans.data ?? [], ready: ready.data ?? [] };
  } catch {
    return { services: [], plans: [], ready: [] };
  }
}

export default async function LandingPage() {
  const { t, locale } = await getI18n();
  const [session, catalog, channels] = await Promise.all([getSession(), loadCatalog(), loadContactChannels()]);
  const chatHref = session?.can("portal.access")
    ? "/portal/support"
    : session
      ? null
      : `/login?next=${encodeURIComponent("/portal/support")}`;
  const pick = (ar: string, en: string | null) => (locale === "en" && en ? en : ar);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Logo name={t.common.appName} />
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

      <main id="main" className="flex-1">
        <section className="bg-primary text-primary-foreground dark:bg-sidebar">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-20 sm:py-28">
            <Badge className="bg-accent text-accent-foreground">{t.landing.heroBadge}</Badge>
            <h1 className="max-w-3xl text-4xl leading-tight font-bold text-white sm:text-5xl">{t.landing.heroTitle}</h1>
            <p className="max-w-2xl text-lg text-slate-300">{t.landing.heroSubtitle}</p>
            <div className="flex flex-wrap gap-3">
              {session ? (
                <Button asChild size="lg" variant="secondary">
                  <Link href={homeFor(session)}>{t.landing.ctaDashboard}</Link>
                </Button>
              ) : (
                <>
                  <Button asChild size="lg" variant="secondary">
                    <Link href="/register">{t.landing.ctaStart}</Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="border-slate-600 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  >
                    <Link href="/login">{t.landing.ctaLogin}</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="features-title">
          <h2 id="features-title" className="mb-8 text-2xl font-bold">
            {t.landing.featuresTitle}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {t.landing.features.map((f, i) => {
              const Icon = FEATURE_ICONS[i] ?? BadgeCheck;
              return (
                <Card key={f.title}>
                  <CardHeader>
                    <Icon className="mb-2 size-6 text-secondary" aria-hidden />
                    <CardTitle>{f.title}</CardTitle>
                    <CardDescription>{f.body}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="border-y bg-card" aria-labelledby="services-title">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 id="services-title" className="mb-8 text-2xl font-bold">
              {t.landing.servicesTitle}
            </h2>
            {catalog.services.length === 0 ? (
              <p className="mb-8 text-muted-foreground">{t.landing.servicesEmpty}</p>
            ) : (
              <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {catalog.services.map((s) => (
                  <Card key={s.id} className="gap-3">
                    <CardHeader>
                      <CardTitle className="text-base">{pick(s.name_ar, s.name_en)}</CardTitle>
                      <CardDescription className="line-clamp-3">
                        {pick(s.description_ar ?? "", s.description_en)}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="mt-auto text-sm">
                      <span className="text-muted-foreground">{t.landing.startingFrom} </span>
                      <span className="font-semibold">{formatMoney(s.base_price, locale)}</span>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            <ContactCard channels={channels} chatHref={chatHref} />
          </div>
        </section>

        {catalog.ready.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="ready-title">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
              <div className="grid gap-1">
                <h2 id="ready-title" className="text-2xl font-bold">
                  {t.readyResearch.title}
                </h2>
                <p className="text-muted-foreground">{t.readyResearch.subtitle}</p>
              </div>
              <Button asChild variant="outline">
                <Link href="/ready-research">{t.readyResearch.viewAll}</Link>
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.ready.map((item) => (
                <ReadyResearchCard
                  key={item.id}
                  item={{ ...item, summary: item.summary ?? "", price: Number(item.price ?? 0) }}
                  href={`/ready-research/${item.id}`}
                  t={t}
                  locale={locale}
                />
              ))}
            </div>
          </section>
        )}

        {catalog.plans.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="plans-title">
            <h2 id="plans-title" className="mb-8 text-2xl font-bold">
              {t.landing.plansTitle}
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {catalog.plans.map((p) => (
                <Card key={p.id} className={p.code === "researcher" ? "border-secondary shadow-md" : ""}>
                  <CardHeader>
                    <CardTitle>{pick(p.name_ar, p.name_en)}</CardTitle>
                    <p className="text-2xl font-bold">
                      {Number(p.price_monthly) === 0 ? (
                        t.landing.free
                      ) : (
                        <>
                          {formatMoney(p.price_monthly, locale)}{" "}
                          <span className="text-sm font-normal text-muted-foreground">{t.landing.perMonth}</span>
                        </>
                      )}
                    </p>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">
                    {fmt(t.landing.aiRequests, { n: formatNumber(p.ai_requests_monthly, locale) })}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} {t.common.appFullName} — {t.landing.footer}
      </footer>
      <SupportLauncherSlot />
    </div>
  );
}
