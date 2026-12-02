"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Send } from "lucide-react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { fmt, formatDate, formatMoney } from "@/lib/i18n/format";
import { quotationSchema, type QuotationInput, type QuotationOutput } from "@/lib/validation/portal";
import type { Enums } from "@/types/database";
import { createQuotationAction, sendQuotationAction } from "../actions";

export type QuotationRow = {
  id: string;
  quotation_number: string | null;
  amount: number;
  deposit_amount: number;
  valid_until: string | null;
  notes: string | null;
  status: Enums<"quotation_status">;
  sent_at: string | null;
  responded_at: string | null;
};

const VARIANT: Record<Enums<"quotation_status">, "outline" | "accent" | "secondary" | "destructive" | "muted"> = {
  draft: "outline",
  sent: "accent",
  accepted: "secondary",
  rejected: "destructive",
  expired: "muted",
};

export function QuotationsCard({
  orderId,
  quotations,
  canWrite,
  suggestedAmount,
  estimate,
  depositPercent,
  hasPortalAccount,
}: {
  orderId: string;
  quotations: QuotationRow[];
  canWrite: boolean;
  suggestedAmount: number;
  estimate: number | null;
  depositPercent: number;
  hasPortalAccount: boolean;
}) {
  const { t, locale } = useI18n();
  const form = useForm<QuotationInput, unknown, QuotationOutput>({
    resolver: zodResolver(quotationSchema),
    defaultValues: {
      orderId,
      amount: String(suggestedAmount || estimate || ""),
      depositAmount: String(Math.round(((suggestedAmount || estimate || 0) * depositPercent) / 100)),
      validUntil: "",
      notes: "",
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  const open = quotations.some((q) => q.status === "sent" || q.status === "accepted");

  return (
    <div className="grid gap-4">
      {!hasPortalAccount && (
        <Alert variant="warning">
          <AlertDescription>{t.quotations.noPortal}</AlertDescription>
        </Alert>
      )}
      {estimate !== null && (
        <p className="text-sm text-muted-foreground">
          {fmt(t.quotations.estimateHint, { n: formatMoney(estimate, locale) })}
        </p>
      )}
      {quotations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.quotations.empty}</p>
      ) : (
        <ul className="grid gap-2">
          {quotations.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div className="grid gap-0.5">
                <span className="font-mono text-xs" dir="ltr">
                  {q.quotation_number}
                </span>
                <span>
                  {formatMoney(q.amount, locale)} · {t.quotations.deposit} {formatMoney(q.deposit_amount, locale)}
                </span>
                {q.valid_until && (
                  <span className="text-xs text-muted-foreground">
                    {t.quotations.validUntil}: {formatDate(q.valid_until, locale)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={VARIANT[q.status]}>{t.quotations.statuses[q.status]}</Badge>
                {canWrite && q.status === "draft" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => sendQuotationAction(q.id, orderId), { success: t.quotations.sent })}
                  >
                    <Send className="rtl:-scale-x-100" /> {t.quotations.send}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canWrite && !open && (
        <form
          noValidate
          className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3"
          onSubmit={form.handleSubmit((v) => run(() => createQuotationAction(v), { success: t.quotations.created }))}
        >
          <p className="font-medium sm:col-span-3">{t.quotations.new}</p>
          <div className="sm:col-span-3">
            <FormError message={error} />
          </div>
          <Field label={`${t.quotations.amount} (IQD)`} error={errors.amount?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("amount")} />
          </Field>
          <Field label={t.quotations.deposit} error={errors.depositAmount?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("depositAmount")} />
          </Field>
          <Field label={t.quotations.validUntil}>
            <Input type="date" dir="ltr" {...form.register("validUntil")} />
          </Field>
          <Field label={t.quotations.notes} className="sm:col-span-3">
            <Textarea rows={2} {...form.register("notes")} />
          </Field>
          <div className="sm:col-span-3">
            <SubmitButton pending={pending} variant="secondary">
              {t.quotations.new}
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
