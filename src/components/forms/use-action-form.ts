"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions";
import { useI18n } from "@/lib/i18n/client";

/** Translate an action error code (t.ops.errors) with a generic fallback. */
export function useOpsError() {
  const { t } = useI18n();
  return (code: string) => (t.ops.errors as Record<string, string>)[code] ?? t.ops.errors.generic;
}

/**
 * Runs a server action from a form: pending state, field-error mapping back into
 * React Hook Form, success toast, then redirect or refresh.
 */
export function useActionForm<TIn extends FieldValues, TOut>(form?: UseFormReturn<TIn, unknown, TOut>) {
  const router = useRouter();
  const opsError = useOpsError();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run<T>(
    action: () => Promise<ActionResult<T>>,
    opts: {
      success?: string;
      redirectTo?: (data: T | undefined) => string | undefined;
      onSuccess?: (data: T | undefined) => void;
      /** Per-call messages for specific error codes (e.g. { notFound: "…" }). */
      errors?: Record<string, string>;
    } = {},
  ) {
    setError(null);
    startTransition(async () => {
      const res = await action();
      if (!res.ok) {
        if (res.fieldErrors && form) {
          for (const [field, message] of Object.entries(res.fieldErrors)) {
            form.setError(field as Path<TIn>, { message });
          }
        }
        setError(opts.errors?.[res.error] ?? opsError(res.error));
        return;
      }
      if (opts.success) toast.success(opts.success);
      opts.onSuccess?.(res.data);
      const target = opts.redirectTo?.(res.data);
      if (target) router.push(target);
      else router.refresh();
    });
  }

  return { pending, error, run, setError };
}
