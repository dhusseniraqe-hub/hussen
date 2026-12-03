"use client";

import { Check, PencilLine, Upload, X } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { expectedMime, MAX_UPLOAD_BYTES } from "@/lib/files/policy";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { createClient } from "@/lib/supabase/client";
import { PORTAL_PAY_METHODS } from "@/lib/validation/portal";
import {
  finalizePortalUploadAction,
  preparePortalUploadAction,
  requestRevisionAction,
  respondQuotationAction,
  submitReceiptPaymentAction,
} from "../actions";

export function QuotationResponse({ quotationId }: { quotationId: string }) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  const { pending, error, run } = useActionForm();
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">{t.myOrders.acceptConfirm}</p>
      <FormError message={error} />
      <div className="grid gap-2">
        <Label htmlFor="q-note">{t.myOrders.rejectNote}</Label>
        <Textarea id="q-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          type="button"
          pending={pending}
          onClick={() =>
            run(() => respondQuotationAction({ quotationId, accept: true, note }), { success: t.myOrders.accepted })
          }
        >
          <Check /> {t.myOrders.accept}
        </SubmitButton>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(() => respondQuotationAction({ quotationId, accept: false, note }), { success: t.myOrders.rejected })
          }
        >
          <X /> {t.myOrders.reject}
        </Button>
      </div>
    </div>
  );
}

export function RevisionRequest({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { pending, error, run } = useActionForm();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <PencilLine /> {t.myOrders.revision}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.myOrders.revision}</DialogTitle>
          <DialogDescription>{t.myOrders.revisionHint}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => requestRevisionAction({ orderId, note }), {
              success: t.myOrders.revisionSent,
              onSuccess: () => setOpen(false),
              errors: { validation: t.validation.required },
            });
          }}
        >
          <FormError message={error} />
          <Textarea rows={5} minLength={5} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          <SubmitButton pending={pending}>{t.myOrders.revision}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Upload a file to the order through the shared verify-and-scan pipeline. Returns the new document id. */
export async function uploadPortalFile(
  orderId: string | null,
  file: File,
  title: string,
  category: "assignment" | "receipt" | "research",
) {
  const prep = await preparePortalUploadAction({
    orderId,
    title,
    category,
    file: { fileName: file.name, size: file.size },
  });
  if (!prep.ok || !prep.data) return { ok: false as const, error: prep.ok ? "generic" : prep.error };
  const supabase = createClient();
  const { error } = await supabase.storage
    .from("documents")
    .uploadToSignedUrl(prep.data.path, prep.data.token, file, { contentType: expectedMime(file.name) ?? undefined });
  if (error) return { ok: false as const, error: "storage" };
  const fin = await finalizePortalUploadAction({
    documentId: prep.data.documentId,
    path: prep.data.path,
    fileName: file.name,
  });
  if (!fin.ok) return { ok: false as const, error: fin.error };
  return { ok: true as const, documentId: prep.data.documentId };
}

export function ReceiptPayment({ orderId, suggested, max }: { orderId: string; suggested: number; max: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(suggested));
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
    if (!file) return setError(t.validation.required);
    if (!expectedMime(file.name) || file.size > MAX_UPLOAD_BYTES) return setError(docErrors.type!);
    startTransition(async () => {
      const up = await uploadPortalFile(orderId, file, `${t.payments.receipt} ${reference}`.trim(), "receipt");
      if (!up.ok) return setError(docErrors[up.error] ?? opsError(up.error));
      const res = await submitReceiptPaymentAction({
        orderId,
        amount,
        method,
        reference,
        documentId: up.documentId,
        idempotencyKey: key,
      });
      if (!res.ok) {
        const map: Record<string, string> = { exceeds: t.myOrders.payExceeds, duplicate: t.myOrders.payDuplicate };
        return setError(map[res.error] ?? opsError(res.error));
      }
      toast.success(t.myOrders.paySubmitted);
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Upload /> {suggested < max ? t.myOrders.payDeposit : t.myOrders.payRemaining}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.myOrders.payment}</DialogTitle>
          <DialogDescription>{t.myOrders.payHint}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="rp-amount">{t.myOrders.payAmount}</Label>
              <Input
                id="rp-amount"
                type="number"
                min={1}
                max={max}
                dir="ltr"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <span className="text-xs text-muted-foreground">
                {t.orders.remaining}: {formatMoney(max, locale)}
              </span>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="rp-method">{t.myOrders.payMethod}</Label>
              <NativeSelect id="rp-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                {PORTAL_PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t.payments.methods[m]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rp-ref">{t.myOrders.payReference}</Label>
            <Input id="rp-ref" dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rp-file">{t.myOrders.payReceipt}</Label>
            <Input
              id="rp-file"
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
