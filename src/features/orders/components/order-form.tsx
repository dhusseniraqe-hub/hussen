"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Calculator } from "lucide-react";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm, useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { CustomerPicker, type PickedCustomer } from "@/features/customers/components/customer-picker";
import { quotePriceAction } from "@/features/services/actions";
import type { ServiceOption } from "@/features/services/queries";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { orderSchema, type OrderInput, type OrderOutput } from "@/lib/validation/operations";
import { Constants } from "@/types/database";
import { saveOrderAction } from "../actions";
import type { StaffOption } from "../queries";

export function OrderForm({
  orderId,
  initial,
  initialCustomer,
  services,
  staff,
  canAssign,
  depositPercent,
}: {
  orderId?: string;
  initial: OrderInput;
  initialCustomer: PickedCustomer | null;
  services: ServiceOption[];
  staff: StaffOption[];
  canAssign: boolean;
  depositPercent: number;
}) {
  const { t, locale } = useI18n();
  const opsError = useOpsError();
  const form = useForm<OrderInput, unknown, OrderOutput>({
    resolver: zodResolver(orderSchema),
    defaultValues: initial,
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  const [customer, setCustomer] = useState<PickedCustomer | null>(initialCustomer);
  const [urgent, setUrgent] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, startQuote] = useTransition();

  const [serviceId, level, pages, price, discount] = useWatch({
    control: form.control,
    name: ["serviceId", "academicLevel", "pages", "price", "discount"],
  });
  const total = Math.max(0, Number(price || 0) - Number(discount || 0));
  const nameOf = (s: ServiceOption) => (locale === "en" && s.name_en) || s.name_ar;

  const calculate = () =>
    startQuote(async () => {
      setQuoteError(null);
      if (!serviceId) return;
      const res = await quotePriceAction({ serviceId, academicLevel: level ?? "", units: pages || 1, urgent });
      if (!res.ok || !res.data) {
        setQuoteError(opsError(res.ok ? "generic" : res.error));
        return;
      }
      form.setValue("price", String(res.data.total), { shouldDirty: true });
      form.setValue(
        "depositRequired",
        String(Math.round((res.data.total - Number(discount || 0)) * depositPercent) / 100),
        {
          shouldDirty: true,
        },
      );
      if (urgent) form.setValue("priority", "urgent");
    });

  const onSubmit = form.handleSubmit((values) =>
    run(() => saveOrderAction(orderId ?? null, values), {
      success: t.common.saved,
      redirectTo: (d) => `/admin/orders/${d?.id ?? orderId}`,
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>{t.ops.details}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t.orders.customer} error={errors.customerId?.message} className="sm:col-span-2">
            <Controller
              control={form.control}
              name="customerId"
              render={({ field }) => (
                <CustomerPicker
                  label={t.orders.customer}
                  invalid={Boolean(errors.customerId)}
                  value={customer}
                  onChange={(c) => {
                    setCustomer(c);
                    field.onChange(c?.id ?? "");
                  }}
                />
              )}
            />
          </Field>
          <Field label={t.orders.orderTitle} error={errors.title?.message} className="sm:col-span-2">
            <Input {...form.register("title")} />
          </Field>
          <Field label={t.orders.service}>
            <NativeSelect {...form.register("serviceId")}>
              <option value="">{t.orders.noService}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {nameOf(s)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.orders.level}>
            <NativeSelect {...form.register("academicLevel")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {Constants.public.Enums.academic_level.map((l) => (
                <option key={l} value={l}>
                  {t.academicLevels[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.orders.pages} error={errors.pages?.message}>
            <Input type="number" min={0} dir="ltr" {...form.register("pages")} />
          </Field>
          <Field label={t.orders.language}>
            <NativeSelect {...form.register("language")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {(["ar", "en", "ku", "other"] as const).map((l) => (
                <option key={l} value={l}>
                  {t.orders.languages[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.orders.details} error={errors.details?.message} className="sm:col-span-2">
            <Textarea rows={5} {...form.register("details")} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.orders.dueDate}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t.orders.orderDate} error={errors.orderDate?.message}>
            <Input type="date" dir="ltr" {...form.register("orderDate")} />
          </Field>
          <Field label={t.orders.dueDate} error={errors.dueDate?.message}>
            <Input type="date" dir="ltr" {...form.register("dueDate")} />
          </Field>
          <Field label={t.orders.priority}>
            <NativeSelect {...form.register("priority")}>
              {Constants.public.Enums.order_priority.map((p) => (
                <option key={p} value={p}>
                  {t.orders.priorities[p]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {canAssign && (
            <Field label={t.orders.assignedTo}>
              <NativeSelect {...form.register("assignedTo")}>
                <option value="">{t.orders.unassigned}</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.orders.financials}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <Button type="button" variant="outline" onClick={calculate} disabled={!serviceId || quoting}>
              <Calculator /> {t.orders.calcPrice}
            </Button>
            <Label className="font-normal">
              <input
                type="checkbox"
                checked={urgent}
                onChange={(e) => setUrgent(e.target.checked)}
                className="size-4 accent-secondary"
              />
              {t.orders.urgent}
            </Label>
            <FormError message={quoteError} />
          </div>
          <Field label={`${t.orders.price} (IQD)`} error={errors.price?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("price")} />
          </Field>
          <Field label={t.orders.discount} error={errors.discount?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("discount")} />
          </Field>
          <Field label={t.orders.deposit} error={errors.depositRequired?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("depositRequired")} />
          </Field>
          <p className="text-sm sm:col-span-3">
            {t.orders.total}: <strong>{formatMoney(total, locale)}</strong>
          </p>
        </CardContent>
      </Card>

      <div>
        <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
