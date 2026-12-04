"use client";

import { FlaskConical, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm, useOpsError } from "@/components/forms/use-action-form";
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
import { uploadPortalFile } from "@/features/portal/components/order-actions";
import { expectedMime, MAX_UPLOAD_BYTES } from "@/lib/files/policy";
import { useI18n } from "@/lib/i18n/client";
import { PORTAL_PAY_METHODS } from "@/lib/validation/portal";
import { submitReadyResearchPaymentAction } from "@/features/ready-research/actions";
import {
  cancelSubscriptionAction,
  choosePlanAction,
  startSubscriptionSandboxAction,
  submitSubscriptionPaymentAction,
} from "../actions";

export function ChoosePlanButton({
  planId,
  period,
  label,
  variant = "default",
}: {
  planId: string;
  period: "monthly" | "yearly";
  label: string;
  variant?: "default" | "outline";
}) {
  const { t } = useI18n();
  const { pending, error, run } = useActionForm();
  return (
    <div className="grid gap-1">
      <Button
        variant={variant}
        disabled={pending}
        onClick={() =>
          run(() => choosePlanAction({ planId, period }), {
            onSuccess: (d) => toast.success(d?.kind === "activated" ? t.plans.activated : t.plans.invoiceCreated),
          })
        }
      >
        {label}
      </Button>
      <FormError message={error} />
    </div>
  );
}

export function CancelRenewalButton() {
  const { t } = useI18n();
  const { pending, run } = useActionForm();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => run(() => cancelSubscriptionAction(), { success: t.plans.cancelled })}
    >
      {t.plans.cancel}
    </Button>
  );
}

export function SubscriptionSandboxButton({ invoiceId }: { invoiceId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await startSubscriptionSandboxAction({ invoiceId });
          if (!res.ok || !res.data) return void toast.error(opsError(res.ok ? "generic" : res.error));
          router.push(res.data.redirectTo);
        })
      }
    >
      <FlaskConical /> {t.plans.payOnline}
    </Button>
  );
}

/** Transfer-receipt payment for a self-service invoice (subscription or ready-made research purchase). */
export function SubscriptionPayDialog({
  invoiceId,
  kind = "subscription",
}: {
  invoiceId: string;
  kind?: "subscription" | "readyResearch";
}) {
  const { t } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<(typeof PORTAL_PAY_METHODS)[number]>("bank_transfer");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const docErrors = t.documents.errors as Record<string, string>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reference.trim() && !file) return setError(t.validation.required);
    if (file && (!expectedMime(file.name) || file.size > MAX_UPLOAD_BYTES)) return setError(docErrors.type!);
    startTransition(async () => {
      let documentId: string | null = null;
      if (file) {
        const up = await uploadPortalFile(null, file, `${t.payments.receipt} ${reference}`.trim(), "receipt");
        if (!up.ok) return setError(docErrors[up.error] ?? opsError(up.error));
        documentId = up.documentId;
      }
      const submitPayment =
        kind === "readyResearch" ? submitReadyResearchPaymentAction : submitSubscriptionPaymentAction;
      const res = await submitPayment({
        invoiceId,
        method,
        reference: reference.trim(),
        documentId,
        idempotencyKey: key,
      });
      if (!res.ok) return setError(opsError(res.error));
      toast.success(kind === "readyResearch" ? t.readyResearch.paySubmitted : t.plans.paySubmitted);
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Upload /> {kind === "readyResearch" ? t.readyResearch.pay : t.plans.pay}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.plans.pay}</DialogTitle>
          <DialogDescription>{t.myOrders.payHint}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <FormError message={error} />
          <div className="grid gap-2">
            <Label htmlFor="sp-method">{t.myOrders.payMethod}</Label>
            <NativeSelect id="sp-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              {PORTAL_PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t.payments.methods[m]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sp-ref">{t.plans.reference}</Label>
            <Input
              id="sp-ref"
              dir="ltr"
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sp-file">{t.plans.receipt}</Label>
            <Input
              id="sp-file"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <SubmitButton pending={pending}>{t.myOrders.paySubmit}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
