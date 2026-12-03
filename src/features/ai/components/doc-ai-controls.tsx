"use client";

import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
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
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { disableDocumentAIAction, enableDocumentAIAction } from "../actions";

/** Explicit per-document consent; processing starts only after the box is ticked and confirmed. */
export function EnableAIDialog({ documentId, retry = false }: { documentId: string; retry?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const { pending, error, run } = useActionForm();
  const errs = t.ai.docs.errors as Record<string, string>;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={retry ? "outline" : "default"}>
          <ShieldCheck /> {retry ? t.ai.docs.retry : t.ai.docs.enable}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.ai.docs.consentTitle}</DialogTitle>
          <DialogDescription className="leading-6">{t.ai.docs.consentBody}</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-secondary"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
          />
          <span>{t.ai.docs.consentCheck}</span>
        </label>
        <Button
          disabled={!agree || pending}
          onClick={() =>
            run(() => enableDocumentAIAction({ documentId, consent: true }), {
              errors: errs,
              onSuccess: (d) => {
                setOpen(false);
                setAgree(false);
                toast.success(fmt(t.ai.docs.processed, { n: d?.chunks ?? 0 }));
              },
            })
          }
        >
          {pending ? t.ai.docs.status.processing : t.ai.docs.enable}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function DisableAIButton({ documentId }: { documentId: string }) {
  const { t } = useI18n();
  const { pending, run } = useActionForm();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => run(() => disableDocumentAIAction({ documentId }), { success: t.ai.docs.disabled })}
    >
      {t.ai.docs.disable}
    </Button>
  );
}
