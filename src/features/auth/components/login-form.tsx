"use client";

import { inputResolver } from "@/lib/forms/resolver";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { loginSchema, type LoginInput } from "@/lib/validation/auth";
import { signInAction } from "../actions";
import { authErrorMessage } from "./error-message";

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(initialError ? authErrorMessage(t, initialError) : null);
  const form = useForm<LoginInput>({
    resolver: inputResolver(loginSchema),
    defaultValues: { email: "", password: "", next },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await signInAction(values);
      if (!res.ok) {
        setError(authErrorMessage(t, res.error));
        return;
      }
      router.replace(res.data?.redirectTo ?? "/auth/continue");
      router.refresh();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-describedby={error ? "login-error" : undefined}>
      <div id="login-error">
        <FormError message={error} />
      </div>
      <Field label={t.auth.email} error={errors.email?.message}>
        <Input type="email" autoComplete="email" inputMode="email" dir="ltr" {...form.register("email")} />
      </Field>
      <Field
        label={
          <span className="flex w-full items-center justify-between">
            {t.auth.password}
            <Link href="/forgot-password" className="text-xs font-normal text-secondary hover:underline">
              {t.auth.forgotPassword}
            </Link>
          </span>
        }
        error={errors.password?.message}
      >
        <Input type="password" autoComplete="current-password" dir="ltr" {...form.register("password")} />
      </Field>
      <SubmitButton pending={pending} className="w-full">
        {t.auth.loginButton}
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        {t.auth.noAccount}{" "}
        <Link href="/register" className="font-medium text-secondary hover:underline">
          {t.auth.registerButton}
        </Link>
      </p>
    </form>
  );
}
