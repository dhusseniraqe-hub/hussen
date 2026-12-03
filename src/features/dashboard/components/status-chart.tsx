"use client";

import { useI18n } from "@/lib/i18n/client";
import { formatNumber } from "@/lib/i18n/format";
import { ORDER_STATUSES } from "@/lib/domain/order-status";
import type { StatusCount } from "../queries";

/**
 * Single-series magnitude by category → horizontal bars in one hue, direct value
 * labels (no legend needed). Plain HTML so it is readable by screen readers as a list.
 */
export function StatusChart({ data }: { data: StatusCount[] }) {
  const { t, locale } = useI18n();
  const counts = new Map(data.map((d) => [d.status, d.total]));
  const max = Math.max(1, ...data.map((d) => d.total));

  return (
    <ul className="grid gap-2.5">
      {ORDER_STATUSES.map((status) => {
        const value = counts.get(status) ?? 0;
        return (
          <li
            key={status}
            className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-3 text-sm"
            title={`${t.orderStatus[status]}: ${value}`}
          >
            <span className="truncate text-muted-foreground">{t.orderStatus[status]}</span>
            <span className="h-2.5 rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-chart-1 transition-[width]"
                style={{ width: `${(value / max) * 100}%`, minWidth: value > 0 ? 6 : 0 }}
              />
            </span>
            <span className="text-end font-medium tabular-nums">{formatNumber(value, locale)}</span>
          </li>
        );
      })}
    </ul>
  );
}
