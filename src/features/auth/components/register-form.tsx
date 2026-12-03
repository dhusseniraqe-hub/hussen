"use client";

import { inputResolver } from "@/lib/forms/resolver";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { registerSchema, type RegisterInput } from "@/lib/validation/auth";
import { signUpAction } from "../actions";
import { authErrorMessage } from "./error-message";

export function RegisterForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const form = useForm<RegisterInput>({
    resolver: inputResolver(registerSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "", accountType: "student" },
  });
  const { errors } = form.formState;
  const accountType = useWatch({ control: form.control, name: "accountType" });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const res = await signUpAction(values);
      if (!res.ok) {
        setError(authErrorMessage(t, res.error));
        return;
      }
      if (res.data?.needsConfirmation) {
        setSent(true);
      } else {
        router.replace(res.data?.redirectTo ?? "/auth/continue");
        router.refresh();
      }
    });
  });

  if (sent) {
    return (
      <Alert variant="success">
        <MailCheck />
        <AlertTitle>{t.auth.checkEmailTitle}</AlertTitle>
        <AlertDescription>{t.auth.checkEmailBody}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={error} />
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t.auth.accountType}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["student", "researcher"] as const).map((type) => (
            <label
              key={type}
              className={cn(
                "flex cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                accountType === type
                  ? "border-secondary bg-secondary/10 font-semibold text-secondary"
                  : "hover:bg-muted",
              )}
            >
              <input type="radio" value={type} className="sr-only" {...form.register("accountType")} />
              {t.auth[type]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t.auth.fullName} error={errors.fullName?.message}>
        <Input autoComplete="name" {...form.register("fullName")} />
      </Field>
      <Field label={t.auth.email} error={errors.email?.message}>
        <Input type="email" autoComplete="email" inputMode="email" dir="ltr" {...form.register("email")} />
      </Field>
      <Field label={t.auth.password} error={errors.password?.message} description={t.validation.passwordMin}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register("password")} />
      </Field>
      <Field label={t.auth.confirmPassword} error={errors.confirmPassword?.message}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register("confirmPassword")} />
      </Field>
      <p className="text-xs text-muted-foreground">{t.auth.terms}</p>
      <SubmitButton pending={pending} className="w-full">
        {t.auth.registerButton}
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        {t.auth.haveAccount}{" "}
        <Link href="/login" className="font-medium text-secondary hover:underline">
          {t.auth.loginButton}
        </Link>
      </p>
    </form>
  );
}
