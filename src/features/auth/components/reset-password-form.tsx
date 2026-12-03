"use client";

import { inputResolver } from "@/lib/forms/resolver";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/validation/auth";
import { updatePasswordAction } from "../actions";
import { authErrorMessage } from "./error-message";

export function ResetPasswordForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ResetPasswordInput>({
    resolver: inputResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await updatePasswordAction(values);
      if (!res.ok) {
        setError(authErrorMessage(t, res.error));
        return;
      }
      toast.success(t.auth.passwordUpdated);
      router.replace(res.data?.redirectTo ?? "/auth/continue");
      router.refresh();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={error} />
      <Field label={t.auth.newPassword} error={errors.password?.message} description={t.validation.passwordMin}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register("password")} />
      </Field>
      <Field label={t.auth.confirmPassword} error={errors.confirmPassword?.message}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register("confirmPassword")} />
      </Field>
      <SubmitButton pending={pending} className="w-full">
        {t.auth.updatePassword}
      </SubmitButton>
    </form>
  );
}
