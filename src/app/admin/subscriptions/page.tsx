import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  EndSubscriptionButton,
  ExpireButton,
  GrantDialog,
  PlanDialog,
} from "@/features/subscriptions/components/admin-controls";
import { adminSubscriptions, aiUsageReport, allPlans } from "@/features/subscriptions/queries";
import { aiStatus } from "@/lib/ai";
import { getEmbedder } from "@/lib/ai/embeddings";
import { isAIToolId } from "@/lib/ai/tool-defs";
import { requireStaff } from "@/lib/auth/session";
import { formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.subscriptionsAdmin.title };
}

export default async function SubscriptionsAdminPage() {
  const session = await requireStaff("/admin/subscriptions");
  const canManage = session.can("subscriptions.manage");
  const canReport = session.can("reports.view");
  if (!canManage && !canReport) return <ForbiddenState />;
  const { t, locale } = await getI18n();
  const T = t.subscriptionsAdmin;
  const [plans, subs, usage] = await Promise.all([
    canManage ? allPlans() : Promise.resolve([]),
    canManage ? adminSubscriptions() : Promise.resolve([]),
    canReport ? aiUsageReport(30) : Promise.resolve([]),
  ]);
  const status = aiStatus();
  const embeddings = Boolean(getEmbedder());
  const name = (p: { name_ar: string; name_en: string } | null) =>
    p ? (locale === "ar" ? p.name_ar : p.name_en) : "—";
  const toolName = (id: string) =>
    isAIToolId(id) ? t.ai.tools[id].title : ((T.toolNames as Record<string, string>)[id] ?? id);

  return (
    <div className="grid gap-6">
      <PageHeader title={T.title} description={T.subtitle} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{T.providerStatus}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3 text-sm">
          <Badge variant={status === "live" ? "secondary" : status === "test" ? "outline" : "destructive"}>
            {status === "live" ? T.providerLive : status === "test" ? T.providerTest : T.providerDisabled}
          </Badge>
          <Badge variant={embeddings ? "secondary" : "muted"}>
            {T.embeddings}: {embeddings ? T.embeddingsOn : T.embeddingsOff}
          </Badge>
        </CardContent>
      </Card>

      {canReport && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{T.usageTitle}</CardTitle>
            <CardDescription>{T.usageRange}</CardDescription>
          </CardHeader>
          <CardContent>
            {usage.length === 0 ? (
              <p className="text-sm text-muted-foreground">{T.noUsage}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{T.tool}</TableHead>
                      <TableHead>{T.requests}</TableHead>
                      <TableHead>{T.blocked}</TableHead>
                      <TableHead>{T.errors}</TableHead>
                      <TableHead>{T.tokensIn}</TableHead>
                      <TableHead>{T.tokensOut}</TableHead>
                      <TableHead>{T.cost}</TableHead>
                      <TableHead>{T.users}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {usage.map((u) => (
                      <TableRow key={u.tool}>
                        <TableCell>{toolName(u.tool)}</TableCell>
                        <TableCell>{formatNumber(Number(u.requests), locale)}</TableCell>
                        <TableCell>{formatNumber(Number(u.blocked), locale)}</TableCell>
                        <TableCell>{formatNumber(Number(u.errors), locale)}</TableCell>
                        <TableCell>{formatNumber(Number(u.input_tokens), locale)}</TableCell>
                        <TableCell>{formatNumber(Number(u.output_tokens), locale)}</TableCell>
                        <TableCell dir="ltr">${Number(u.cost_usd).toFixed(4)}</TableCell>
                        <TableCell>{formatNumber(Number(u.users), locale)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canManage && (
        <>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">{T.plans}</CardTitle>
              <PlanDialog />
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{T.plan}</TableHead>
                    <TableHead>{T.priceMonthly}</TableHead>
                    <TableHead>{T.priceYearly}</TableHead>
                    <TableHead>{T.aiMonthly}</TableHead>
                    <TableHead>{T.searchDaily}</TableHead>
                    <TableHead>{T.status}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plans.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <span className="font-medium">{name(p)}</span>{" "}
                        <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                          {p.code}
                        </span>
                      </TableCell>
                      <TableCell>{formatMoney(p.price_monthly, locale)}</TableCell>
                      <TableCell>{formatMoney(p.price_yearly, locale)}</TableCell>
                      <TableCell>{formatNumber(p.ai_requests_monthly, locale)}</TableCell>
                      <TableCell>{formatNumber(p.search_requests_daily, locale)}</TableCell>
                      <TableCell>
                        <Badge variant={p.is_active ? "secondary" : "muted"}>
                          {p.is_active ? T.active : T.inactive}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <PlanDialog
                          plan={{ ...p, price_monthly: Number(p.price_monthly), price_yearly: Number(p.price_yearly) }}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">{T.subscriptions}</CardTitle>
              <div className="flex gap-2">
                <ExpireButton />
                <GrantDialog plans={plans.filter((p) => p.is_active).map((p) => ({ id: p.id, name: name(p) }))} />
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {subs.length === 0 ? (
                <p className="text-sm text-muted-foreground">{T.empty}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{T.user}</TableHead>
                      <TableHead>{T.plan}</TableHead>
                      <TableHead>{T.status}</TableHead>
                      <TableHead>{T.period}</TableHead>
                      <TableHead>{T.ends}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {subs.map((s) => {
                      const live = ["trialing", "active", "past_due"].includes(s.status);
                      return (
                        <TableRow key={s.id}>
                          <TableCell>
                            <span className="grid">
                              <span>{s.profile?.full_name || "—"}</span>
                              <span className="text-xs text-muted-foreground" dir="ltr">
                                {s.profile?.email}
                              </span>
                            </span>
                          </TableCell>
                          <TableCell>{name(s.plan)}</TableCell>
                          <TableCell>
                            <Badge variant={live ? "secondary" : "muted"}>{T.statuses[s.status]}</Badge>
                          </TableCell>
                          <TableCell>{s.billing_period === "yearly" ? t.plans.yearly : t.plans.monthly}</TableCell>
                          <TableCell>
                            {new Date(s.current_period_end).getFullYear() > 2100
                              ? "∞"
                              : formatDate(s.current_period_end, locale)}
                          </TableCell>
                          <TableCell>{live && <EndSubscriptionButton id={s.id} />}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
