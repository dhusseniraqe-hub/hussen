"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { quotePriceAction } from "@/features/services/actions";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { serviceRequestSchema, type ServiceRequestInput, type ServiceRequestOutput } from "@/lib/validation/portal";
import { Constants } from "@/types/database";
import { submitRequestAction } from "../actions";
import type { PortalService } from "../queries";

export function RequestForm({
  services,
  initialServiceId,
  defaultLevel,
}: {
  services: PortalService[];
  initialServiceId: string;
  defaultLevel: string;
}) {
  const { t, locale } = useI18n();
  const form = useForm<ServiceRequestInput, unknown, ServiceRequestOutput>({
    resolver: zodResolver(serviceRequestSchema),
    defaultValues: {
      serviceId: initialServiceId,
      title: "",
      details: "",
      academicLevel: (defaultLevel as ServiceRequestInput["academicLevel"]) ?? "",
      pages: "",
      language: "ar",
      dueDate: "",
      urgent: false,
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  const [serviceId, level, pages, urgent] = useWatch({
    control: form.control,
    name: ["serviceId", "academicLevel", "pages", "urgent"],
  });
  const [estimate, setEstimate] = useState<number | null>(null);
  const service = services.find((s) => s.id === serviceId);
  const nameOf = (s: PortalService) => (locale === "en" && s.name_en) || s.name_ar;

  // Live smart price estimate (debounced), from the same DB function used by staff.
  useEffect(() => {
    if (!serviceId) return;
    const h = setTimeout(async () => {
      const res = await quotePriceAction({
        serviceId,
        academicLevel: level ?? "",
        units: pages || 1,
        urgent: Boolean(urgent),
      });
      setEstimate(res.ok && res.data ? res.data.total : null);
    }, 300);
    return () => clearTimeout(h);
  }, [serviceId, level, pages, urgent]);

  return (
    <form
      noValidate
      className="grid gap-6 lg:grid-cols-3"
      onSubmit={form.handleSubmit((v) =>
        run(() => submitRequestAction(v), {
          success: t.request.submitted,
          redirectTo: (d) => (d ? `/portal/orders/${d.id}` : undefined),
          errors: { tooMany: t.request.tooMany },
        }),
      )}
    >
      <Card className="lg:col-span-2">
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormError message={error} />
          </div>
          <Field label={t.request.service} error={errors.serviceId?.message} className="sm:col-span-2">
            <NativeSelect {...form.register("serviceId")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {nameOf(s)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field
            label={t.request.workTitle}
            description={t.request.workTitleHint}
            error={errors.title?.message}
            className="sm:col-span-2"
          >
            <Input {...form.register("title")} />
          </Field>
          <Field
            label={t.request.details}
            description={t.request.detailsHint}
            error={errors.details?.message}
            className="sm:col-span-2"
          >
            <Textarea rows={6} {...form.register("details")} />
          </Field>
          <Field label={t.request.level}>
            <NativeSelect {...form.register("academicLevel")}>
              <option value="">{t.profile.selectPlaceholder}</option>
              {Constants.public.Enums.academic_level.map((l) => (
                <option key={l} value={l}>
                  {t.academicLevels[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.request.pages} error={errors.pages?.message}>
            <Input
              type="number"
              min={1}
              dir="ltr"
              disabled={service?.pricing_unit === "fixed"}
              {...form.register("pages")}
            />
          </Field>
          <Field label={t.request.language}>
            <NativeSelect {...form.register("language")}>
              {(["ar", "en", "ku", "other"] as const).map((l) => (
                <option key={l} value={l}>
                  {t.orders.languages[l]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.request.dueDate} error={errors.dueDate?.message}>
            <Input type="date" dir="ltr" {...form.register("dueDate")} />
          </Field>
          <Label className="font-normal sm:col-span-2">
            <input type="checkbox" className="size-4 accent-secondary" {...form.register("urgent")} />
            {t.request.urgent}
          </Label>
        </CardContent>
      </Card>

      <div className="grid h-fit gap-4">
        <Card>
          <CardContent className="grid gap-2" aria-live="polite">
            <p className="text-sm text-muted-foreground">{t.request.estimate}</p>
            <p className="text-3xl font-bold">{estimate === null ? "—" : formatMoney(estimate, locale)}</p>
            <p className="text-xs text-muted-foreground">{t.request.estimateHint}</p>
          </CardContent>
        </Card>
        <Alert>
          <Info />
          <AlertDescription>{t.request.integrity}</AlertDescription>
        </Alert>
        <p className="text-xs text-muted-foreground">{t.request.filesAfter}</p>
        <SubmitButton pending={pending} size="lg">
          {t.request.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
