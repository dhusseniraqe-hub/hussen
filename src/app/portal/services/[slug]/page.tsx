import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PriceCalculator } from "@/features/services/components/price-calculator";
import { serviceBySlug } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.portalNav.services };
}

export default async function PortalServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requirePortalUser(`/portal/services/${slug}`);
  const { t, locale } = await getI18n();
  const s = await serviceBySlug(slug);
  if (!s) notFound();
  const pick = (ar: string | null, en: string | null) => (locale === "en" && en) || ar || "";

  return (
    <div className="grid gap-6">
      <PageHeader
        title={pick(s.name_ar, s.name_en)}
        actions={
          <Button asChild>
            <Link href={`/portal/request?service=${s.slug}`}>{t.request.requestThis}</Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="grid gap-4">
            <p className="leading-relaxed whitespace-pre-line">{pick(s.description_ar, s.description_en)}</p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt className="text-muted-foreground">{t.request.from}</dt>
              <dd className="font-semibold">{formatMoney(s.base_price, locale)}</dd>
              <dt className="text-muted-foreground">{t.services.pricingUnit}</dt>
              <dd>{t.services.units[s.pricing_unit as keyof typeof t.services.units]}</dd>
              {s.estimated_days ? (
                <>
                  <dt className="text-muted-foreground">{t.services.estimatedDays}</dt>
                  <dd>{fmt(t.request.days, { n: s.estimated_days })}</dd>
                </>
              ) : null}
            </dl>
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t.request.integrity}</p>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{t.services.calculator}</CardTitle>
          </CardHeader>
          <CardContent>
            <PriceCalculator serviceId={s.id} pricingUnit={s.pricing_unit} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
