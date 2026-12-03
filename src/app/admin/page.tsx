import { AlertTriangle, CheckCircle2, ClipboardList, Coins, Landmark, Receipt, TrendingUp, Users } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/features/dashboard/components/kpi-card";
import { RevenueChart } from "@/features/dashboard/components/revenue-chart";
import { StatusChart } from "@/features/dashboard/components/status-chart";
import { loadDashboard } from "@/features/dashboard/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatMoney, formatNumber } from "@/lib/i18n/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.dashboard.title };
}

export default async function DashboardPage() {
  const session = await requireStaff("/admin");
  const { t, locale } = await getI18n();
  if (!session.can("dashboard.view")) return <ForbiddenState />;

  const { kpis, series, statuses } = await loadDashboard();
  const canFinance = session.can("finance.read");
  const canExpenses = session.can("expenses.read");
  const hasActivity = kpis.customers_total > 0 || kpis.orders_total > 0;
  const firstName = session.profile.full_name.split(" ")[0] || session.email || "";

  return (
    <div className="grid gap-6">
      <PageHeader title={fmt(t.dashboard.welcome, { name: firstName })} description={t.dashboard.subtitle} />

      <section aria-label={t.dashboard.title} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={t.dashboard.kpis.customers}
          value={formatNumber(kpis.customers_total, locale)}
          hint={fmt(t.dashboard.kpis.newCustomers, { n: formatNumber(kpis.customers_new_30d, locale) })}
          icon={Users}
        />
        <KpiCard
          label={t.dashboard.kpis.ordersOpen}
          value={formatNumber(kpis.orders_open, locale)}
          hint={fmt(t.dashboard.kpis.ordersTotal, { n: formatNumber(kpis.orders_total, locale) })}
          icon={ClipboardList}
        />
        <KpiCard
          label={t.dashboard.kpis.ordersOverdue}
          value={formatNumber(kpis.orders_overdue, locale)}
          hint={t.dashboard.kpis.overdueHint}
          icon={AlertTriangle}
          tone={kpis.orders_overdue > 0 ? "warning" : "default"}
        />
        <KpiCard
          label={t.dashboard.kpis.completed}
          value={formatNumber(kpis.orders_completed_30d, locale)}
          icon={CheckCircle2}
        />
      </section>

      {canFinance ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label={t.dashboard.kpis.revenue} value={formatMoney(kpis.revenue_30d, locale)} icon={TrendingUp} />
          {canExpenses && (
            <>
              <KpiCard
                label={t.dashboard.kpis.expenses}
                value={formatMoney(kpis.expenses_30d, locale)}
                icon={Receipt}
              />
              <KpiCard
                label={t.dashboard.kpis.profit}
                value={formatMoney(kpis.revenue_30d - kpis.expenses_30d, locale)}
                icon={Landmark}
              />
            </>
          )}
          <KpiCard label={t.dashboard.kpis.receivables} value={formatMoney(kpis.receivables, locale)} icon={Coins} />
        </section>
      ) : (
        <Alert>
          <AlertDescription>{t.dashboard.financeHidden}</AlertDescription>
        </Alert>
      )}

      {!hasActivity && <EmptyState title={t.common.noResults} description={t.dashboard.noData} />}

      <div className="grid gap-4 xl:grid-cols-3">
        {canFinance && (
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>{t.dashboard.revenueChart}</CardTitle>
            </CardHeader>
            <CardContent>
              <RevenueChart data={series} />
            </CardContent>
          </Card>
        )}
        <Card className={canFinance ? "" : "xl:col-span-3"}>
          <CardHeader>
            <CardTitle>{t.dashboard.statusChart}</CardTitle>
          </CardHeader>
          <CardContent>
            <StatusChart data={statuses} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
