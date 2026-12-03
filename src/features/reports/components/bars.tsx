/** Single-series horizontal bars (magnitude by category) with direct value labels. */
export function Bars({ items, format }: { items: { label: string; value: number }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="grid gap-2">
      {items.map((i) => (
        <li key={i.label} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">{i.label}</span>
          <span className="h-2.5 rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-chart-1"
              style={{ width: `${(i.value / max) * 100}%`, minWidth: i.value > 0 ? 6 : 0 }}
            />
          </span>
          <span className="font-medium tabular-nums">{format(i.value)}</span>
        </li>
      ))}
    </ul>
  );
}
