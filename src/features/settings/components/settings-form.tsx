"use client";

import { inputResolver } from "@/lib/forms/resolver";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { settingsSchema, type SettingsInput } from "@/lib/validation/settings";
import { saveSettingsAction } from "../actions";

export function SettingsForm({ initial, readOnly }: { initial: SettingsInput; readOnly: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SettingsInput>({
    resolver: inputResolver(settingsSchema),
    defaultValues: initial,
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await saveSettingsAction(values);
      if (!res.ok) {
        setError(res.error === "forbidden" ? t.common.forbiddenBody : t.common.errorBody);
        return;
      }
      toast.success(t.common.saved);
      router.refresh();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <FormError message={error} />
      <fieldset disabled={readOnly || pending} className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t.settings.officeSection}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t.settings.officeName} error={errors.officeName?.message}>
              <Input {...form.register("officeName")} />
            </Field>
            <Field label={t.settings.officePhone} error={errors.officePhone?.message}>
              <Input type="tel" dir="ltr" {...form.register("officePhone")} />
            </Field>
            <Field label={t.settings.officeEmail} error={errors.officeEmail?.message}>
              <Input type="email" dir="ltr" {...form.register("officeEmail")} />
            </Field>
            <Field
              label={t.settings.officeWhatsapp}
              description={t.settings.officeWhatsappHint}
              error={errors.officeWhatsapp?.message}
            >
              <Input type="tel" dir="ltr" placeholder="+964 770 000 0000" {...form.register("officeWhatsapp")} />
            </Field>
            <Field
              label={t.settings.officeTelegram}
              description={t.settings.officeTelegramHint}
              error={errors.officeTelegram?.message}
            >
              <Input dir="ltr" placeholder="@bahith_iq" {...form.register("officeTelegram")} />
            </Field>
            <Field label={t.settings.currency} description={t.settings.fixedHint}>
              <Input value="IQD" readOnly disabled dir="ltr" />
            </Field>
            <Field label={t.settings.officeAddress} error={errors.officeAddress?.message} className="sm:col-span-2">
              <Textarea rows={2} {...form.register("officeAddress")} />
            </Field>
            <Field label={t.settings.timezone} description={t.settings.fixedHint}>
              <Input value="Asia/Baghdad" readOnly disabled dir="ltr" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.settings.securitySection}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-start justify-between gap-4">
              <div className="grid gap-1">
                <Label htmlFor="mfaRequired">{t.settings.mfaRequired}</Label>
                <p className="text-sm text-muted-foreground">{t.settings.mfaRequiredHint}</p>
              </div>
              <Controller
                control={form.control}
                name="mfaRequired"
                render={({ field }) => (
                  <Switch id="mfaRequired" checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.settings.ordersSection}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t.settings.depositPercent} error={errors.depositPercent?.message}>
              <Input type="number" min={0} max={100} step={1} dir="ltr" {...form.register("depositPercent")} />
            </Field>
          </CardContent>
        </Card>
      </fieldset>
      {!readOnly && (
        <div>
          <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
        </div>
      )}
    </form>
  );
}
