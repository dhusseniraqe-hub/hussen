"use client";

import { FileText } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { createInvoiceAction } from "../actions";

export function CreateInvoiceDialog({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const { pending, error, run } = useActionForm();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <FileText /> {t.invoices.createFromOrder}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.invoices.createFromOrder}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createInvoiceAction({ orderId, dueDate, notes }), {
              success: t.invoices.created,
              redirectTo: (d) => (d ? `/admin/invoices/${d.id}` : undefined),
              errors: { alreadyInvoiced: t.invoices.alreadyInvoiced },
            });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-2">
            <Label htmlFor="inv-due">{t.invoices.dueDate}</Label>
            <Input id="inv-due" type="date" dir="ltr" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="inv-notes">{t.invoices.notes}</Label>
            <Textarea id="inv-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <SubmitButton pending={pending}>{t.invoices.createFromOrder}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
