import { Check, Clock, Receipt } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { QuotaCard } from "@/features/ai/components/quota-card";
import { aiOverview } from "@/features/ai/queries";
import { searchQuota } from "@/features/research/queries";
import {
  CancelRenewalButton,
  ChoosePlanButton,
  SubscriptionPayDialog,
  SubscriptionSandboxButton,
} from "@/features/subscriptions/components/plan-controls";
import { activePlans, mySubscriptionState } from "@/features/subscriptions/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { sandboxGatewayEnabled } from "@/lib/integrations/payments/sandbox";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.plans.title };
}

export default async function PlansPage() {
  const session = await requirePortalUser("/portal/plans");
  const { t, locale } = await getI18n();
  const [plans, state, { quota }, search] = await Promise.all([
    activePlans(),
    mySubscriptionState(session.userId),
    aiOverview(),
    searchQuota(),
  ]);
  const name = (p: { name_ar: string; name_en: string }) => (locale === "ar" ? p.name_ar : p.name_en);
  const currentCode = quota.plan ?? "free";
  const current = plans.find((p) => p.code === currentCode);
  const sub = state.subscription;
  const inv = state.openInvoice;
  const invPlan = inv ? plans.find((p) => p.id === inv.subscription_plan_id) : null;
  const sandbox = sandboxGatewayEnabled();

  return (
    <div className="grid gap-6">
      <PageHeader title={t.plans.title} description={t.plans.subtitle} />

      {inv && (
        <Alert variant="warning">
          <Receipt />
          <AlertTitle>
            {t.plans.openInvoice} <span dir="ltr">{inv.invoice_number}</span>
          </AlertTitle>
          <AlertDescription className="grid gap-3">
            <span>
              {fmt(t.plans.openInvoiceBody, {
                plan: invPlan ? name(invPlan) : "",
                period: inv.billing_period === "yearly" ? t.plans.yearly : t.plans.monthly,
                amount: formatMoney(inv.balance, locale),
              })}
            </span>
            {inv.pending > 0 ? (
              <span className="flex items-center gap-2 font-medium">
                <Clock className="size-4" aria-hidden /> {t.plans.pendingConfirm}
              </span>
            ) : (
              <span className="flex flex-wrap gap-2">
                <SubscriptionPayDialog invoiceId={inv.id} />
                {sandbox && <SubscriptionSandboxButton invoiceId={inv.id} />}
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>{t.plans.current}</CardDescription>
            <CardTitle>{current ? name(current) : t.plans.free}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm text-muted-foreground">
            {sub && current && current.code !== "free" && (
              <span>
                {fmt(sub.cancel_at_period_end ? t.plans.cancelsAt : t.plans.renews, {
                  date: formatDate(sub.current_period_end, locale),
                })}
              </span>
            )}
            <span>
              {t.research.title}: {search.used} / {search.limit ?? "∞"}
            </span>
          </CardContent>
          {sub && current && current.code !== "free" && !sub.cancel_at_period_end && (
            <CardFooter>
              <CancelRenewalButton />
            </CardFooter>
          )}
        </Card>
        <QuotaCard quota={quota} t={t} planName={current ? name(current) : t.plans.free} />
      </div>

      <section className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const isCurrent = p.code === currentCode;
          const desc = locale === "ar" ? p.description_ar : p.description_en;
          const features = [
            fmt(t.plans.aiRequests, { n: formatNumber(p.ai_requests_monthly, locale) }),
            fmt(t.plans.searches, { n: formatNumber(p.search_requests_daily, locale) }),
            fmt(t.plans.storage, { n: formatNumber(p.storage_mb, locale) }),
            fmt(t.plans.projects, { n: formatNumber(p.max_projects, locale) }),
          ];
          const free = Number(p.price_monthly) === 0 && Number(p.price_yearly) === 0;
          return (
            <Card key={p.id} className={isCurrent ? "border-secondary" : undefined}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {name(p)}
                  {isCurrent && <Badge variant="secondary">{t.plans.currentBadge}</Badge>}
                </CardTitle>
                {desc && <CardDescription>{desc}</CardDescription>}
                <p className="pt-2 text-2xl font-bold">
                  {free ? t.plans.free : formatMoney(p.price_monthly, locale)}
                  {!free && <span className="text-sm font-normal text-muted-foreground"> {t.plans.perMonth}</span>}
                </p>
                {!free && Number(p.price_yearly) > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(p.price_yearly, locale)} {t.plans.perYear}
                  </p>
                )}
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2 text-sm">
                  {features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <Check className="size-4 text-secondary" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
              </CardContent>
              {!isCurrent && (
                <CardFooter className="flex flex-wrap gap-2">
                  {free ? (
                    <ChoosePlanButton planId={p.id} period="monthly" label={t.plans.switchFree} variant="outline" />
                  ) : (
                    <>
                      <ChoosePlanButton
                        planId={p.id}
                        period="monthly"
                        label={`${t.plans.choose} · ${t.plans.monthly}`}
                      />
                      {Number(p.price_yearly) > 0 && (
                        <ChoosePlanButton
                          planId={p.id}
                          period="yearly"
                          variant="outline"
                          label={`${t.plans.choose} · ${t.plans.yearly}`}
                        />
                      )}
                    </>
                  )}
                </CardFooter>
              )}
            </Card>
          );
        })}
      </section>
    </div>
  );
}
