"use client";

import { inputResolver } from "@/lib/forms/resolver";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/lib/validation/auth";
import { forgotPasswordAction } from "../actions";
import { authErrorMessage } from "./error-message";

export function ForgotPasswordForm() {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const form = useForm<ForgotPasswordInput>({
    resolver: inputResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await forgotPasswordAction(values);
      if (!res.ok) setError(authErrorMessage(t, res.error));
      else setSent(true);
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={error} />
      {sent ? (
        <Alert variant="success">
          <MailCheck />
          <AlertDescription>{t.auth.resetSent}</AlertDescription>
        </Alert>
      ) : (
        <>
          <Field label={t.auth.email} error={form.formState.errors.email?.message}>
            <Input type="email" autoComplete="email" dir="ltr" {...form.register("email")} />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            {t.auth.sendResetLink}
          </SubmitButton>
        </>
      )}
      <Link href="/login" className="text-center text-sm text-secondary hover:underline">
        {t.common.back}
      </Link>
    </form>
  );
}
