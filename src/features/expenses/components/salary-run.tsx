"use client";

import { Banknote } from "lucide-react";
import { useState } from "react";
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
import { useI18n } from "@/lib/i18n/client";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { fmt } from "@/lib/i18n/format";
import { generateSalariesAction } from "../actions";
import { toast } from "sonner";

export function SalaryRun() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(todayInBaghdad().slice(0, 7));
  const { pending, error, run } = useActionForm();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Banknote /> {t.expenses.salaries}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.expenses.salaries}</DialogTitle>
          <DialogDescription>{t.expenses.salariesHint}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => generateSalariesAction({ period }), {
              onSuccess: (d) => {
                toast.success(fmt(t.expenses.generated, { n: d?.count ?? 0 }));
                setOpen(false);
              },
            });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-2">
            <Label htmlFor="salary-period">{t.expenses.period}</Label>
            <Input
              id="salary-period"
              type="month"
              dir="ltr"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            />
          </div>
          <SubmitButton pending={pending}>{t.expenses.generate}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
