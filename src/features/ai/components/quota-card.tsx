import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dictionary } from "@/lib/i18n";
import { fmt } from "@/lib/i18n/format";
import type { AIQuota } from "../queries";

export function QuotaCard({ quota, t, planName }: { quota: AIQuota; t: Dictionary; planName: string }) {
  const pct = quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 100;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{t.ai.usage}</CardTitle>
        <Button asChild size="sm" variant="outline">
          <Link href="/portal/plans">{t.ai.upgrade}</Link>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-2">
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={quota.used}
          aria-valuemin={0}
          aria-valuemax={quota.limit}
          aria-label={t.ai.usage}
        >
          <div className={pct >= 90 ? "h-full bg-destructive" : "h-full bg-secondary"} style={{ width: `${pct}%` }} />
        </div>
        <p className="text-sm">{fmt(t.ai.usageOf, { used: quota.used, limit: quota.limit })}</p>
        <p className="text-xs text-muted-foreground">{fmt(t.ai.plan, { plan: planName })}</p>
      </CardContent>
    </Card>
  );
}
