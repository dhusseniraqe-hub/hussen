import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PriceCalculator } from "@/features/services/components/price-calculator";
import { PriceRules } from "@/features/services/components/price-rules";
import { ServiceForm } from "@/features/services/components/service-form";
import { getService } from "@/features/services/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.services.title };
}

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/services/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("services.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getService(id);
  if (!data) notFound();
  const s = data.service;
  const canManage = session.can("services.manage");

  return (
    <div className="grid gap-6">
      <PageHeader title={(locale === "en" && s.name_en) || s.name_ar} description={s.slug} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t.ops.details}</CardTitle>
          </CardHeader>
          <CardContent>
            <ServiceForm
              serviceId={s.id}
              readOnly={!canManage}
              initial={{
                nameAr: s.name_ar,
                nameEn: s.name_en ?? "",
                slug: s.slug,
                category: s.category,
                descriptionAr: s.description_ar ?? "",
                descriptionEn: s.description_en ?? "",
                pricingUnit: s.pricing_unit as "fixed",
                basePrice: String(s.base_price),
                estimatedDays: s.estimated_days?.toString() ?? "",
                isPublic: s.is_public,
                isActive: s.is_active,
                sortOrder: String(s.sort_order),
              }}
            />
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
      <Card>
        <CardHeader>
          <CardTitle>{t.services.rules}</CardTitle>
        </CardHeader>
        <CardContent>
          <PriceRules serviceId={s.id} rules={data.rules} canManage={canManage} />
        </CardContent>
      </Card>
    </div>
  );
}
