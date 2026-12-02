"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { formatMoney } from "@/lib/i18n/format";
import { MANUAL_METHODS, paymentSchema, type PaymentInput, type PaymentOutput } from "@/lib/validation/finance";
import { Constants } from "@/types/database";
import { recordPaymentAction } from "../actions";

const newKey = () => crypto.randomUUID();

export function RecordPaymentDialog({
  orderId,
  remaining,
  depositDue,
  canConfirm,
}: {
  orderId: string;
  remaining: number;
  depositDue: number;
  canConfirm: boolean;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const defaults = (): PaymentInput => ({
    orderId,
    amount: String(depositDue > 0 ? Math.min(depositDue, remaining) : remaining),
    method: "cash",
    purpose: depositDue > 0 ? "deposit" : "installment",
    reference: "",
    paidAt: todayInBaghdad(),
    notes: "",
    confirmNow: canConfirm,
    idempotencyKey: newKey(),
  });
  const form = useForm<PaymentInput, unknown, PaymentOutput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: defaults(),
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset(defaults()); // fresh idempotency key per dialog session
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" disabled={remaining <= 0}>
          <Plus /> {t.payments.record}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.payments.record}</DialogTitle>
          <DialogDescription>
            {t.orders.remaining}: {formatMoney(remaining, locale)}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit((v) =>
            run(() => recordPaymentAction(v), {
              success: t.payments.recorded,
              onSuccess: () => setOpen(false),
              errors: { duplicate: t.payments.duplicate, exceeds: t.payments.exceeds },
            }),
          )}
        >
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${t.payments.amount} (IQD)`} error={errors.amount?.message}>
              <Input type="number" min={1} step={250} dir="ltr" {...form.register("amount")} />
            </Field>
            <Field label={t.payments.paidAt} error={errors.paidAt?.message}>
              <Input type="date" dir="ltr" {...form.register("paidAt")} />
            </Field>
            <Field label={t.payments.method}>
              <NativeSelect {...form.register("method")}>
                {MANUAL_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t.payments.methods[m]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.payments.purpose}>
              <NativeSelect {...form.register("purpose")}>
                {Constants.public.Enums.payment_purpose
                  .filter((p) => p !== "subscription")
                  .map((p) => (
                    <option key={p} value={p}>
                      {t.payments.purposes[p]}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
            <Field label={t.payments.reference} error={errors.reference?.message} className="sm:col-span-2">
              <Input dir="ltr" {...form.register("reference")} />
            </Field>
            <Field label={t.payments.notes} className="sm:col-span-2">
              <Textarea rows={2} {...form.register("notes")} />
            </Field>
          </div>
          {canConfirm && (
            <div className="grid gap-1">
              <Label className="font-normal">
                <input type="checkbox" className="size-4 accent-secondary" {...form.register("confirmNow")} />
                {t.payments.confirmNow}
              </Label>
              <p className="text-xs text-muted-foreground">{t.payments.confirmNowHint}</p>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t.payments.gatewaysNote}</p>
          <SubmitButton pending={pending}>{t.payments.record}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
