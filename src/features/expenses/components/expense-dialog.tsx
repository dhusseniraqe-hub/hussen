"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useI18n } from "@/lib/i18n/client";
import { todayInBaghdad } from "@/lib/i18n/dates";
import {
  EXPENSE_CATEGORIES,
  expenseSchema,
  MANUAL_METHODS,
  type ExpenseInput,
  type ExpenseOutput,
} from "@/lib/validation/finance";
import { saveExpenseAction } from "../actions";

export function ExpenseDialog({ expenseId, initial }: { expenseId?: string; initial?: ExpenseInput }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const defaults: ExpenseInput = initial ?? {
    category: "other",
    description: "",
    amount: "",
    expenseDate: todayInBaghdad(),
    paidTo: "",
    paymentMethod: "cash",
  };
  const form = useForm<ExpenseInput, unknown, ExpenseOutput>({
    resolver: zodResolver(expenseSchema),
    defaultValues: defaults,
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset(defaults);
      }}
    >
      <DialogTrigger asChild>
        {expenseId ? (
          <Button variant="ghost" size="icon" aria-label={t.expenses.editTitle}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> {t.expenses.new}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{expenseId ? t.expenses.editTitle : t.expenses.new}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit((v) =>
            run(() => saveExpenseAction(expenseId ?? null, v), {
              success: t.common.saved,
              onSuccess: () => setOpen(false),
            }),
          )}
        >
          <div className="sm:col-span-2">
            <FormError message={error} />
          </div>
          <Field label={t.expenses.category}>
            <NativeSelect {...form.register("category")}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t.expenses.categories[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={`${t.expenses.amount} (IQD)`} error={errors.amount?.message}>
            <Input type="number" min={1} step={250} dir="ltr" {...form.register("amount")} />
          </Field>
          <Field label={t.expenses.description} error={errors.description?.message} className="sm:col-span-2">
            <Input {...form.register("description")} />
          </Field>
          <Field label={t.expenses.date} error={errors.expenseDate?.message}>
            <Input type="date" dir="ltr" {...form.register("expenseDate")} />
          </Field>
          <Field label={t.expenses.method}>
            <NativeSelect {...form.register("paymentMethod")}>
              <option value="">—</option>
              {MANUAL_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t.payments.methods[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.expenses.paidTo} className="sm:col-span-2">
            <Input {...form.register("paidTo")} />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton pending={pending}>{t.common.save}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
