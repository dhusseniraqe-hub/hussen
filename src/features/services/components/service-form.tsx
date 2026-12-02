"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { serviceSchema, type ServiceInput, type ServiceOutput } from "@/lib/validation/operations";
import { saveServiceAction } from "../actions";

const UNITS = ["fixed", "per_page", "per_word", "per_hour"] as const;

export function ServiceForm({
  serviceId,
  initial,
  readOnly = false,
}: {
  serviceId?: string;
  initial?: Partial<ServiceInput>;
  readOnly?: boolean;
}) {
  const { t } = useI18n();
  const form = useForm<ServiceInput, unknown, ServiceOutput>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      nameAr: "",
      nameEn: "",
      slug: "",
      category: "general",
      descriptionAr: "",
      descriptionEn: "",
      pricingUnit: "fixed",
      basePrice: "0",
      estimatedDays: "",
      isPublic: true,
      isActive: true,
      sortOrder: "0",
      ...initial,
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    run(() => saveServiceAction(serviceId ?? null, values), {
      success: t.common.saved,
      redirectTo: (d) => (serviceId ? undefined : `/admin/services/${d?.id}`),
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={error} />
      <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
        <Field label={t.services.nameAr} error={errors.nameAr?.message}>
          <Input {...form.register("nameAr")} />
        </Field>
        <Field label={t.services.nameEn} error={errors.nameEn?.message}>
          <Input dir="ltr" {...form.register("nameEn")} />
        </Field>
        <Field label={t.services.slug} description={t.services.slugHint} error={errors.slug?.message}>
          <Input dir="ltr" {...form.register("slug")} />
        </Field>
        <Field label={t.services.category} error={errors.category?.message}>
          <Input dir="ltr" {...form.register("category")} />
        </Field>
        <Field label={t.services.pricingUnit}>
          <NativeSelect {...form.register("pricingUnit")}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {t.services.units[u]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={`${t.services.basePrice} (IQD)`} error={errors.basePrice?.message}>
          <Input type="number" min={0} step={250} dir="ltr" {...form.register("basePrice")} />
        </Field>
        <Field label={t.services.estimatedDays} error={errors.estimatedDays?.message}>
          <Input type="number" min={0} max={365} dir="ltr" {...form.register("estimatedDays")} />
        </Field>
        <Field label={t.services.sortOrder} error={errors.sortOrder?.message}>
          <Input type="number" min={0} dir="ltr" {...form.register("sortOrder")} />
        </Field>
        <Field label={t.services.descriptionAr} className="sm:col-span-2">
          <Textarea rows={3} {...form.register("descriptionAr")} />
        </Field>
        <Field label={t.services.descriptionEn} className="sm:col-span-2">
          <Textarea rows={3} dir="ltr" {...form.register("descriptionEn")} />
        </Field>
        {(["isPublic", "isActive"] as const).map((name) => (
          <div key={name} className="flex items-center gap-3">
            <Controller
              control={form.control}
              name={name}
              render={({ field }) => <Switch id={name} checked={field.value} onCheckedChange={field.onChange} />}
            />
            <Label htmlFor={name}>{t.services[name]}</Label>
          </div>
        ))}
      </fieldset>
      {!readOnly && (
        <div>
          <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
        </div>
      )}
    </form>
  );
}
