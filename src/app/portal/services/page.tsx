import { Clock, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { portalServices } from "@/features/portal/queries";
import { ContactCard } from "@/features/support/components/contact-channels";
import { loadContactChannels } from "@/features/support/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.portalNav.services };
}

export default async function PortalServicesPage() {
  await requirePortalUser("/portal/services");
  const { t, locale } = await getI18n();
  const [services, channels] = await Promise.all([portalServices(), loadContactChannels()]);
  const pick = (ar: string | null, en: string | null) => (locale === "en" && en) || ar || "";

  return (
    <>
      <PageHeader title={t.landing.servicesTitle} description={t.request.subtitle} />
      {services.length === 0 ? (
        <EmptyState icon={Sparkles} title={t.request.noServices} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Card key={s.id} className="gap-4">
              <CardHeader>
                <CardTitle>{pick(s.name_ar, s.name_en)}</CardTitle>
                <CardDescription className="line-clamp-3">{pick(s.description_ar, s.description_en)}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t.request.from}</span>
                <span className="font-semibold">{formatMoney(s.base_price, locale)}</span>
                <Badge variant="muted">{t.services.units[s.pricing_unit as keyof typeof t.services.units]}</Badge>
                {s.estimated_days ? (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="size-3" aria-hidden /> {fmt(t.request.days, { n: s.estimated_days })}
                  </span>
                ) : null}
              </CardContent>
              <CardFooter className="mt-auto gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/portal/services/${s.slug}`}>{t.ops.details}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href={`/portal/request?service=${s.slug}`}>{t.request.requestThis}</Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
      <div className="mt-8">
        <ContactCard channels={channels} chatHref="/portal/support" />
      </div>
    </>
  );
}
