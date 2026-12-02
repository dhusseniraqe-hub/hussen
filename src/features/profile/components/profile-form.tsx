"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck, ShieldOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useI18n } from "@/lib/i18n/client";
import { ENABLED_LOCALES, LOCALE_META } from "@/lib/i18n/config";
import { Constants, type Tables } from "@/types/database";
import { profileSchema, type ProfileFormInput, type ProfileFormOutput } from "@/lib/validation/profile";
import { updateProfileAction } from "../actions";
import type { ProfileOptions } from "../queries";

export function ProfileForm({
  profile,
  email,
  options,
  mfaEnabled,
  mfaHref,
}: {
  profile: Tables<"profiles">;
  email: string | null;
  options: ProfileOptions;
  mfaEnabled: boolean;
  mfaHref: string;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<ProfileFormInput, unknown, ProfileFormOutput>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: profile.full_name,
      phone: profile.phone ?? "",
      locale: profile.locale === "en" ? "en" : "ar",
      universityId: profile.university_id ?? "",
      departmentId: profile.department_id ?? "",
      academicLevel: profile.academic_level ?? "",
    },
  });
  const { errors } = form.formState;
  const universityId = useWatch({ control: form.control, name: "universityId" });
  const departments = options.departments.filter((d) => d.university_id === universityId);
  const nameOf = (row: { name_ar: string; name_en: string | null }) => (locale === "en" && row.name_en) || row.name_ar;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await updateProfileAction(values);
      if (!res.ok) {
        setError(t.common.errorBody);
        return;
      }
      toast.success(t.common.saved);
      router.refresh();
    });
  });

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>{t.profile.title}</CardTitle>
          <CardDescription dir="ltr" className="text-start">
            {email}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormError message={error} />
            </div>
            <Field label={t.auth.fullName} error={errors.fullName?.message}>
              <Input autoComplete="name" {...form.register("fullName")} />
            </Field>
            <Field label={t.profile.phone} error={errors.phone?.message}>
              <Input
                type="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="+964 7xx xxx xxxx"
                {...form.register("phone")}
              />
            </Field>
            <Field label={t.profile.university}>
              <NativeSelect {...form.register("universityId", { onChange: () => form.setValue("departmentId", "") })}>
                <option value="">{t.profile.selectPlaceholder}</option>
                {options.universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {nameOf(u)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.profile.department}>
              <NativeSelect disabled={!universityId} {...form.register("departmentId")}>
                <option value="">{t.profile.selectPlaceholder}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {nameOf(d)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.profile.academicLevel}>
              <NativeSelect {...form.register("academicLevel")}>
                <option value="">{t.profile.selectPlaceholder}</option>
                {Constants.public.Enums.academic_level.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {t.academicLevels[lvl]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.profile.locale}>
              <NativeSelect {...form.register("locale")}>
                {ENABLED_LOCALES.map((l) => (
                  <option key={l} value={l}>
                    {LOCALE_META[l].label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div className="sm:col-span-2">
              <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle>{t.profile.security}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-2 text-sm">
            {mfaEnabled ? (
              <ShieldCheck className="size-5 text-secondary" aria-hidden />
            ) : (
              <ShieldOff className="size-5 text-muted-foreground" aria-hidden />
            )}
            {mfaEnabled ? t.profile.mfaOn : t.profile.mfaOff}
          </div>
          {!mfaEnabled && (
            <Button asChild variant="outline">
              <Link href={mfaHref}>{t.profile.enableMfa}</Link>
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link href="/reset-password">{t.profile.changePassword}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
