import { BookMarked, FileSearch, type LucideIcon, SearchCheck, ShieldCheck, Sparkles, Unplug } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { QuotaCard } from "@/features/ai/components/quota-card";
import { aiOverview } from "@/features/ai/queries";
import { activePlans } from "@/features/subscriptions/queries";
import { AI_TOOL_IDS, GROUNDED_TOOLS } from "@/lib/ai/tool-defs";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ai.title };
}

function ToolCard({
  href,
  icon: Icon,
  title,
  body,
  badge,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  body: string;
  badge?: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Card className="h-full transition-colors group-hover:border-secondary/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="size-5 text-secondary" aria-hidden />
            {title}
            {badge && <Badge variant="muted">{badge}</Badge>}
          </CardTitle>
          <CardDescription>{body}</CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}

export default async function AIHubPage() {
  const session = await requirePortalUser("/portal/ai");
  if (!session.can("ai.use")) notFound();
  const { t, locale } = await getI18n();
  const [{ status, quota }, plans] = await Promise.all([aiOverview(), activePlans()]);
  const plan = plans.find((p) => p.code === quota.plan);
  const planName = plan ? (locale === "ar" ? plan.name_ar : plan.name_en) : t.plans.free;

  return (
    <div className="grid gap-6">
      <PageHeader title={t.ai.title} description={t.ai.subtitle} />
      {status === "disabled" && (
        <Alert variant="warning">
          <Unplug />
          <AlertTitle>{t.ai.disabledTitle}</AlertTitle>
          <AlertDescription>{t.ai.disabledBody}</AlertDescription>
        </Alert>
      )}
      {status === "test" && (
        <Alert variant="warning">
          <Sparkles />
          <AlertDescription>{t.ai.testMode}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Alert variant="success">
          <ShieldCheck />
          <AlertTitle>{t.ai.integrityTitle}</AlertTitle>
          <AlertDescription className="leading-6">{t.ai.integrityBody}</AlertDescription>
        </Alert>
        <QuotaCard quota={quota} t={t} planName={planName} />
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ToolCard href="/portal/ai/documents" icon={FileSearch} {...t.ai.extra.chat} />
        <ToolCard
          href="/portal/ai/references-check"
          icon={SearchCheck}
          {...t.ai.extra.refcheck}
          badge={t.ai.noAiBadge}
        />
        <ToolCard href="/portal/references" icon={BookMarked} {...t.ai.extra.citations} />
        {AI_TOOL_IDS.map((id) => (
          <ToolCard
            key={id}
            href={`/portal/ai/tools/${id}`}
            icon={GROUNDED_TOOLS.includes(id) ? BookMarked : Sparkles}
            {...t.ai.tools[id]}
          />
        ))}
      </section>
    </div>
  );
}
