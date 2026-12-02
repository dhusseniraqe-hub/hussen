"use client";

import { Calculator } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { Constants } from "@/types/database";
import { quotePriceAction, type Quote } from "../actions";

export function PriceCalculator({ serviceId, pricingUnit }: { serviceId: string; pricingUnit: string }) {
  const { t, locale } = useI18n();
  const opsError = useOpsError();
  const [level, setLevel] = useState("");
  const [units, setUnits] = useState("1");
  const [urgent, setUrgent] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const calc = () =>
    startTransition(async () => {
      setError(null);
      const res = await quotePriceAction({ serviceId, academicLevel: level, units, urgent });
      if (res.ok) setQuote(res.data ?? null);
      else setError(opsError(res.error));
    });

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t.services.calculatorHint}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="calc-level">{t.customers.level}</Label>
          <NativeSelect id="calc-level" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">{t.services.anyLevel}</option>
            {Constants.public.Enums.academic_level.map((l) => (
              <option key={l} value={l}>
                {t.academicLevels[l]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="calc-units">{t.services.quantity}</Label>
          <Input
            id="calc-units"
            type="number"
            min={0}
            dir="ltr"
            value={units}
            disabled={pricingUnit === "fixed"}
            onChange={(e) => setUnits(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            type="checkbox"
            checked={urgent}
            onChange={(e) => setUrgent(e.target.checked)}
            className="size-4 accent-secondary"
          />
          {t.services.urgent}
        </label>
      </div>
      <Button variant="outline" onClick={calc} disabled={pending} className="w-fit">
        <Calculator /> {t.services.calculate}
      </Button>
      <FormError message={error} />
      {quote && (
        <div className="rounded-lg bg-muted p-4" aria-live="polite">
          <p className="text-sm text-muted-foreground">{t.services.estimate}</p>
          <p className="text-2xl font-bold">{formatMoney(quote.total, locale)}</p>
          <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
            {formatMoney(quote.unitPrice, "en")} × {quote.units}
            {quote.minPrice > 0 ? ` · min ${formatMoney(quote.minPrice, "en")}` : ""}
            {urgent ? ` · ×${quote.urgentMultiplier}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
