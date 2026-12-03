import {
  BookMarked,
  BrainCircuit,
  ClipboardList,
  Crown,
  FileCheck2,
  GraduationCap,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/states/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OrderCard } from "@/features/portal/components/order-card";
import { portalDashboard } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

const TOOL_LINKS = [
  { key: "research", href: "/portal/research", icon: Search },
  { key: "references", href: "/portal/references", icon: BookMarked },
  { key: "ai", href: "/portal/ai", icon: BrainCircuit },
  { key: "plans", href: "/portal/plans", icon: Crown },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.portal.title };
}

export default async function PortalHome() {
  const session = await requirePortalUser("/portal");
  const { t, locale } = await getI18n();
  const p = session.profile;
  const profileIncomplete = !p.university_id || !p.academic_level || !p.phone;
  const name = p.full_name.split(" ")[0] || "";
  const d = await portalDashboard();

  const stats = [
    { label: t.myOrders.title, value: d.activeCount, icon: ClipboardList },
    { label: t.myOrders.quotation, value: d.quotationsToReview, icon: FileCheck2 },
    { label: t.orderStatus.awaiting_payment, value: d.awaitingPayment, icon: Wallet },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={fmt(t.portal.welcome, { name })}
        description={t.portal.subtitle}
        actions={
          <Button asChild>
            <Link href="/portal/services">
              <Plus /> {t.myOrders.newRequest}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label} className="gap-0 py-4">
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="text-2xl font-bold">{formatNumber(s.value, locale)}</p>
              </div>
              <s.icon className="size-6 text-secondary" aria-hidden />
            </CardContent>
          </Card>
        ))}
      </div>

      {profileIncomplete && (
        <Card className="border-accent/50 bg-accent/5">
          <CardHeader className="flex flex-row items-center gap-4">
            <GraduationCap className="size-8 shrink-0 text-accent" aria-hidden />
            <div className="grid flex-1 gap-1">
              <CardTitle>{t.portal.completeProfile}</CardTitle>
              <CardDescription>{t.portal.completeProfileBody}</CardDescription>
            </div>
            <Button asChild variant="secondary">
              <Link href="/portal/profile">{t.common.profile}</Link>
            </Button>
          </CardHeader>
        </Card>
      )}

      <section className="grid gap-3" aria-labelledby="recent-orders">
        <div className="flex items-center justify-between">
          <h2 id="recent-orders" className="text-lg font-semibold">
            {t.myOrders.title}
          </h2>
          {d.orders.length > 0 && (
            <Link href="/portal/orders" className="text-sm text-secondary hover:underline">
              {t.common.all}
            </Link>
          )}
        </div>
        {d.orders.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={t.myOrders.empty}
            description={t.myOrders.emptyHint}
            action={
              <Button asChild>
                <Link href="/portal/services">{t.portalNav.services}</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {d.orders.slice(0, 4).map((o) => (
              <OrderCard key={o.id} o={o} t={t} locale={locale} />
            ))}
          </div>
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t.portal.toolsTitle}</CardTitle>
          <CardDescription>{t.portal.toolsBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TOOL_LINKS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex items-center gap-3 rounded-lg border p-4 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <item.icon className="size-5 shrink-0 text-secondary" aria-hidden />
                  {t.portalNav[item.key]}
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
