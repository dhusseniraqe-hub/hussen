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
import type { StaffOption } from "@/features/orders/queries";
import { useI18n } from "@/lib/i18n/client";
import { employeeSchema, type EmployeeInput, type EmployeeOutput } from "@/lib/validation/operations";
import { saveEmployeeAction } from "../actions";

export function EmployeeForm({
  employeeId,
  initial,
  accounts,
  readOnly = false,
}: {
  employeeId?: string;
  initial?: Partial<EmployeeInput>;
  accounts: StaffOption[];
  readOnly?: boolean;
}) {
  const { t } = useI18n();
  const form = useForm<EmployeeInput, unknown, EmployeeOutput>({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      fullName: "",
      jobTitle: "",
      phone: "",
      email: "",
      hireDate: "",
      baseSalary: "",
      profileId: "",
      isActive: true,
      notes: "",
      ...initial,
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((v) =>
        run(() => saveEmployeeAction(employeeId ?? null, v), {
          success: t.common.saved,
          redirectTo: () => "/admin/employees",
          errors: { validation: t.ops.errors.validation },
        }),
      )}
    >
      <FormError message={error} />
      <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
        <Field label={t.employees.name} error={errors.fullName?.message}>
          <Input {...form.register("fullName")} />
        </Field>
        <Field label={t.employees.jobTitle} error={errors.jobTitle?.message}>
          <Input {...form.register("jobTitle")} />
        </Field>
        <Field label={t.employees.phone} error={errors.phone?.message}>
          <Input type="tel" dir="ltr" {...form.register("phone")} />
        </Field>
        <Field label={t.employees.email} error={errors.email?.message}>
          <Input type="email" dir="ltr" {...form.register("email")} />
        </Field>
        <Field label={t.employees.hireDate}>
          <Input type="date" dir="ltr" {...form.register("hireDate")} />
        </Field>
        <Field label={`${t.employees.baseSalary} (IQD)`} error={errors.baseSalary?.message}>
          <Input type="number" min={0} step={1000} dir="ltr" {...form.register("baseSalary")} />
        </Field>
        <Field
          label={t.employees.account}
          description={t.employees.accountHint}
          error={errors.profileId?.message}
          className="sm:col-span-2"
        >
          <NativeSelect {...form.register("profileId")}>
            <option value="">{t.employees.noAccount}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.employees.notes} className="sm:col-span-2">
          <Textarea rows={3} {...form.register("notes")} />
        </Field>
        <div className="flex items-center gap-3">
          <Controller
            control={form.control}
            name="isActive"
            render={({ field }) => <Switch id="emp-active" checked={field.value} onCheckedChange={field.onChange} />}
          />
          <Label htmlFor="emp-active">{t.employees.active}</Label>
        </div>
      </fieldset>
      {!readOnly && (
        <div>
          <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
        </div>
      )}
    </form>
  );
}
