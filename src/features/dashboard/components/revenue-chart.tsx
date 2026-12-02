"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useI18n } from "@/lib/i18n/client";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { SeriesPoint } from "../queries";

const SERIES = [
  { key: "revenue", color: "var(--color-chart-1)" },
  { key: "expenses", color: "var(--color-chart-2)" },
] as const;

/** Two series, same unit (IQD) → one shared axis. Legend + hover tooltip + hidden data table. */
export function RevenueChart({ data }: { data: SeriesPoint[] }) {
  const { t, locale, dir } = useI18n();
  const labels = { revenue: t.dashboard.revenue, expenses: t.dashboard.expenses };
  const compact = new Intl.NumberFormat(locale === "ar" ? "ar-IQ" : "en-GB", { notation: "compact" });

  return (
    <figure className="grid gap-3">
      <figcaption className="flex flex-wrap items-center gap-4 text-sm">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-2 text-muted-foreground">
            <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} aria-hidden />
            {labels[s.key]}
          </span>
        ))}
      </figcaption>
      <div className="h-72 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis
              dataKey="day"
              reversed={dir === "rtl"}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              tickFormatter={(d: string) => formatDate(d, locale).replace(/\s?\d{4}$/, "")}
            />
            <YAxis
              orientation={dir === "rtl" ? "right" : "left"}
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              tickFormatter={(v: number) => compact.format(v)}
            />
            <Tooltip
              cursor={{ stroke: "var(--color-muted-foreground)", strokeDasharray: "3 3" }}
              contentStyle={{
                background: "var(--color-popover)",
                border: "1px solid var(--color-border)",
                borderRadius: 8,
                color: "var(--color-popover-foreground)",
                direction: dir,
              }}
              labelFormatter={(d) => formatDate(String(d), locale)}
              formatter={(value, name) => [
                formatMoney(Number(value), locale),
                labels[name as keyof typeof labels] ?? name,
              ]}
            />
            {SERIES.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--color-card)" }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{t.dashboard.revenueChart}</caption>
        <thead>
          <tr>
            <th scope="col">{t.audit.time}</th>
            <th scope="col">{labels.revenue}</th>
            <th scope="col">{labels.expenses}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.day}>
              <th scope="row">{formatDate(p.day, locale)}</th>
              <td>{formatMoney(p.revenue, locale)}</td>
              <td>{formatMoney(p.expenses, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
