import Link from "next/link";
import { OrderStatusBadge, ProgressBar } from "@/components/data/badges";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { MyOrder } from "../queries";

export function OrderCard({ o, t, locale }: { o: MyOrder; t: Dictionary; locale: Locale }) {
  const money =
    Number(o.total) > 0
      ? formatMoney(o.total, locale)
      : o.estimated_price
        ? `≈ ${formatMoney(o.estimated_price, locale)}`
        : null;
  return (
    <Link
      href={`/portal/orders/${o.id}`}
      className="grid gap-3 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-secondary"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <span className="font-mono text-xs text-muted-foreground" dir="ltr">
            {o.order_number}
          </span>
          <span className="font-medium">{o.title}</span>
        </div>
        <OrderStatusBadge status={o.status} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <ProgressBar value={o.progress} label={t.orders.progress} />
        <span>
          {o.due_date ? `${t.orders.dueDate}: ${formatDate(o.due_date, locale)}` : formatDate(o.created_at, locale)}
        </span>
        {money && <span className="font-medium text-foreground">{money}</span>}
      </div>
    </Link>
  );
}
