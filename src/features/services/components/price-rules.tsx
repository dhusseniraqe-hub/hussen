"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { servicePriceSchema, type ServicePriceInput, type ServicePriceOutput } from "@/lib/validation/operations";
import { Constants, type Tables } from "@/types/database";
import { addPriceRuleAction, setPriceRuleActiveAction } from "../actions";

export function PriceRules({
  serviceId,
  rules,
  canManage,
}: {
  serviceId: string;
  rules: Tables<"service_prices">[];
  canManage: boolean;
}) {
  const { t, locale } = useI18n();
  const form = useForm<ServicePriceInput, unknown, ServicePriceOutput>({
    resolver: zodResolver(servicePriceSchema),
    defaultValues: {
      serviceId,
      academicLevel: "",
      unitPrice: "",
      minPrice: "0",
      urgentMultiplier: "1.5",
      validFrom: "",
      validTo: "",
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t.services.rulesHint}</p>
      {rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.services.noRules}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.customers.level}</TableHead>
              <TableHead>{t.services.unitPrice}</TableHead>
              <TableHead>{t.services.minPrice}</TableHead>
              <TableHead>{t.services.urgentMultiplier}</TableHead>
              <TableHead>{t.services.validFrom}</TableHead>
              <TableHead>{t.common.status}</TableHead>
              {canManage && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((r) => (
              <TableRow key={r.id} className={r.is_active ? "" : "opacity-60"}>
                <TableCell>{r.academic_level ? t.academicLevels[r.academic_level] : t.services.anyLevel}</TableCell>
                <TableCell>{formatMoney(r.unit_price, locale)}</TableCell>
                <TableCell>{formatMoney(r.min_price, locale)}</TableCell>
                <TableCell dir="ltr" className="text-start">
                  ×{Number(r.urgent_multiplier)}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDate(r.valid_from, locale)}
                  {r.valid_to ? ` → ${formatDate(r.valid_to, locale)}` : ""}
                </TableCell>
                <TableCell>
                  <Badge variant={r.is_active ? "secondary" : "muted"}>
                    {r.is_active ? t.common.active : t.common.inactive}
                  </Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        run(() => setPriceRuleActiveAction(r.id, serviceId, !r.is_active), { success: t.common.saved })
                      }
                    >
                      {r.is_active ? t.services.deactivate : t.ops.restore}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {canManage && (
        <form
          noValidate
          onSubmit={form.handleSubmit((v) =>
            run(() => addPriceRuleAction(v), { success: t.common.saved, onSuccess: () => form.reset() }),
          )}
          className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3"
        >
          <p className="font-medium sm:col-span-3">{t.services.addRule}</p>
          <div className="sm:col-span-3">
            <FormError message={error} />
          </div>
          <Field label={t.customers.level}>
            <NativeSelect {...form.register("academicLevel")}>
              <option value="">{t.services.anyLevel}</option>
              {Constants.public.Enums.academic_level.map((l) => (
                <option key={l} value={l}>
                  {t.academicLevels[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.services.unitPrice} error={errors.unitPrice?.message}>
            <Input type="number" min={0} dir="ltr" {...form.register("unitPrice")} />
          </Field>
          <Field label={t.services.minPrice} error={errors.minPrice?.message}>
            <Input type="number" min={0} dir="ltr" {...form.register("minPrice")} />
          </Field>
          <Field label={t.services.urgentMultiplier} error={errors.urgentMultiplier?.message}>
            <Input type="number" min={1} max={10} step={0.1} dir="ltr" {...form.register("urgentMultiplier")} />
          </Field>
          <Field label={t.services.validFrom}>
            <Input type="date" dir="ltr" {...form.register("validFrom")} />
          </Field>
          <Field label={t.services.validTo} error={errors.validTo?.message}>
            <Input type="date" dir="ltr" {...form.register("validTo")} />
          </Field>
          <div className="sm:col-span-3">
            <SubmitButton pending={pending} variant="secondary">
              {t.services.addRule}
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
