import type { ReactNode } from "react";

/** Definition list used on detail pages. */
export function DetailList({ items }: { items: { label: string; value: ReactNode; wide?: boolean }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className={it.wide ? "sm:col-span-2" : undefined}>
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
          <dd className="mt-1 text-sm break-words whitespace-pre-line">{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
