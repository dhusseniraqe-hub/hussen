"use client";

import { Check, Loader2, Search, X } from "lucide-react";
import { useEffect, useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { searchCustomersAction } from "../actions";

export type PickedCustomer = { id: string; full_name: string; customer_number: string | null; phone: string | null };

/** Accessible async combobox (WAI-ARIA listbox pattern) for picking a customer. */
export function CustomerPicker({
  value,
  onChange,
  invalid,
  describedBy,
  id,
  label,
}: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  invalid?: boolean;
  describedBy?: string;
  id?: string;
  label?: string;
}) {
  const { t } = useI18n();
  const listId = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedCustomer[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const h = setTimeout(
      () =>
        startTransition(async () => {
          const res = await searchCustomersAction(q);
          setResults(res.ok ? (res.data ?? []) : []);
          setActive(0);
        }),
      200,
    );
    return () => clearTimeout(h);
  }, [q, open]);

  if (value) {
    return (
      <div className="flex h-9 items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 text-sm">
        <span className="truncate">
          {value.full_name}{" "}
          <span className="text-xs text-muted-foreground" dir="ltr">
            {value.customer_number}
          </span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => onChange(null)}
          aria-label={t.ops.reset}
        >
          <X />
        </Button>
      </div>
    );
  }

  const choose = (c: PickedCustomer) => {
    onChange(c);
    setOpen(false);
    setQ("");
  };

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id={id}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        className="ps-9"
        placeholder={t.orders.selectCustomer}
        value={q}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && results[active]) {
            e.preventDefault();
            choose(results[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md"
        >
          {pending && (
            <li className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> {t.common.loading}
            </li>
          )}
          {!pending && results.length === 0 && (
            <li className="px-2 py-2 text-sm text-muted-foreground">{t.common.noResults}</li>
          )}
          {!pending &&
            results.map((c, i) => (
              <li
                key={c.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(c);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                  i === active && "bg-muted",
                )}
              >
                <Check className={cn("size-4", i === active ? "opacity-100" : "opacity-0")} aria-hidden />
                <span className="flex-1 truncate">{c.full_name}</span>
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {c.customer_number} {c.phone ? `· ${c.phone}` : ""}
                </span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
