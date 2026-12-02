"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileOptions } from "@/features/profile/queries";
import { useI18n } from "@/lib/i18n/client";
import { customerSchema, type CustomerInput, type CustomerOutput } from "@/lib/validation/operations";
import { Constants } from "@/types/database";
import { createCustomerAction, updateCustomerAction } from "../actions";

const SOURCES = ["office", "portal", "whatsapp", "referral", "social", "import", "other"] as const;

export function CustomerForm({
  customerId,
  initial,
  options,
}: {
  customerId?: string;
  initial?: Partial<CustomerInput>;
  options: ProfileOptions;
}) {
  const { t, locale } = useI18n();
  const form = useForm<CustomerInput, unknown, CustomerOutput>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      whatsapp: "",
      email: "",
      universityId: "",
      departmentId: "",
      specialization: "",
      academicLevel: "",
      studyYear: "",
      city: "",
      source: "office",
      internalNotes: "",
      ...initial,
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  const universityId = useWatch({ control: form.control, name: "universityId" });
  const departments = options.departments.filter((d) => d.university_id === universityId);
  const nameOf = (r: { name_ar: string; name_en: string | null }) => (locale === "en" && r.name_en) || r.name_ar;

  const onSubmit = form.handleSubmit((values) =>
    run(() => (customerId ? updateCustomerAction(customerId, values) : createCustomerAction(values)), {
      success: t.common.saved,
      redirectTo: (data) => `/admin/customers/${data?.id ?? customerId}`,
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>{t.customers.contact}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t.customers.name} error={errors.fullName?.message} className="sm:col-span-2">
            <Input autoComplete="off" {...form.register("fullName")} />
          </Field>
          <Field label={t.customers.phone} error={errors.phone?.message}>
            <Input type="tel" dir="ltr" placeholder="+964 7xx xxx xxxx" {...form.register("phone")} />
          </Field>
          <Field label={t.customers.whatsapp} error={errors.whatsapp?.message}>
            <Input type="tel" dir="ltr" {...form.register("whatsapp")} />
          </Field>
          <Field label={t.customers.email} error={errors.email?.message}>
            <Input type="email" dir="ltr" {...form.register("email")} />
          </Field>
          <Field label={t.customers.city} error={errors.city?.message}>
            <Input {...form.register("city")} />
          </Field>
          <Field label={t.customers.source}>
            <NativeSelect {...form.register("source")}>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {t.customers.sources[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.customers.academic}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t.customers.university}>
            <NativeSelect {...form.register("universityId", { onChange: () => form.setValue("departmentId", "") })}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {options.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {nameOf(u)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.customers.department}>
            <NativeSelect disabled={!universityId} {...form.register("departmentId")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {nameOf(d)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.customers.specialization} error={errors.specialization?.message}>
            <Input {...form.register("specialization")} />
          </Field>
          <Field label={t.customers.level}>
            <NativeSelect {...form.register("academicLevel")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {Constants.public.Enums.academic_level.map((l) => (
                <option key={l} value={l}>
                  {t.academicLevels[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.customers.studyYear} error={errors.studyYear?.message}>
            <Input type="number" min={1} max={10} dir="ltr" {...form.register("studyYear")} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.customers.internalNotes}</CardTitle>
        </CardHeader>
        <CardContent>
          <Field
            label={t.customers.internalNotes}
            description={t.customers.internalNotesHint}
            error={errors.internalNotes?.message}
          >
            <Textarea rows={4} {...form.register("internalNotes")} />
          </Field>
        </CardContent>
      </Card>

      <div>
        <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
