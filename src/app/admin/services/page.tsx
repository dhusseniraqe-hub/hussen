import { Plus, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listServices } from "@/features/services/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.services.title };
}

export default async function ServicesPage() {
  const session = await requireStaff("/admin/services");
  const { t, locale } = await getI18n();
  if (!session.can("services.read")) return <ForbiddenState />;
  const services = await listServices();

  return (
    <>
      <PageHeader
        title={t.services.title}
        description={t.services.subtitle}
        actions={
          session.can("services.manage") && (
            <Button asChild>
              <Link href="/admin/services/new">
                <Plus /> {t.services.new}
              </Link>
            </Button>
          )
        }
      />
      <Card>
        <CardContent>
          {services.length === 0 ? (
            <EmptyState icon={Sparkles} title={t.services.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.services.name}</TableHead>
                  <TableHead>{t.services.category}</TableHead>
                  <TableHead>{t.services.pricingUnit}</TableHead>
                  <TableHead>{t.services.basePrice}</TableHead>
                  <TableHead>{t.services.estimatedDays}</TableHead>
                  <TableHead>{t.common.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {services.map((s) => (
                  <TableRow key={s.id} className={s.is_active ? "" : "opacity-60"}>
                    <TableCell>
                      <Link href={`/admin/services/${s.id}`} className="font-medium hover:underline">
                        {(locale === "en" && s.name_en) || s.name_ar}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {s.category}
                    </TableCell>
                    <TableCell>{t.services.units[s.pricing_unit as keyof typeof t.services.units]}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatMoney(s.base_price, locale)}</TableCell>
                    <TableCell>{s.estimated_days ?? "—"}</TableCell>
                    <TableCell className="flex flex-wrap gap-1">
                      <Badge variant={s.is_active ? "secondary" : "muted"}>
                        {s.is_active ? t.common.active : t.common.inactive}
                      </Badge>
                      {s.is_public && <Badge variant="outline">{t.nav.portal}</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
