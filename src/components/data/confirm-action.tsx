"use client";

import { useState, type ReactNode } from "react";
import { useActionForm } from "@/components/forms/use-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormError } from "@/components/forms/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/actions";
import { useI18n } from "@/lib/i18n/client";

/** Button that asks for confirmation before running a server action. */
export function ConfirmAction({
  trigger,
  description,
  confirmLabel,
  action,
  success,
  redirectTo,
  destructive = false,
}: {
  trigger: ReactNode;
  description: string;
  confirmLabel: string;
  action: () => Promise<ActionResult<unknown>>;
  success: string;
  redirectTo?: string;
  destructive?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useActionForm();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.ops.confirmTitle}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <SubmitButton
            type="button"
            pending={pending}
            variant={destructive ? "destructive" : "default"}
            onClick={() => run(action, { success, redirectTo: () => redirectTo, onSuccess: () => setOpen(false) })}
          >
            {confirmLabel}
          </SubmitButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
