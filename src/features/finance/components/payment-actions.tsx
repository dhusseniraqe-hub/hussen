"use client";

import { Check, Undo2, X } from "lucide-react";
import { ConfirmAction } from "@/components/data/confirm-action";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import type { Enums } from "@/types/database";
import { transitionPaymentAction } from "../actions";

/** Allowed next steps mirror public.payment_status_transition_allowed(). */
export function PaymentActions({
  paymentId,
  status,
  canConfirm,
  canWrite,
}: {
  paymentId: string;
  status: Enums<"payment_status">;
  canConfirm: boolean;
  canWrite: boolean;
}) {
  const { t } = useI18n();
  const { pending, run } = useActionForm();
  const go = (to: "confirmed" | "failed" | "cancelled") =>
    run(() => transitionPaymentAction({ paymentId, to }), {
      success: t.payments.updated,
      errors: { exceeds: t.payments.exceeds },
    });

  if (status === "pending") {
    return (
      <div className="flex justify-end gap-1">
        {canConfirm && (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => go("confirmed")}>
            <Check /> {t.payments.confirm}
          </Button>
        )}
        {canWrite && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => go("failed")}>
            <X /> {t.payments.reject}
          </Button>
        )}
      </div>
    );
  }
  if (status === "confirmed" && canConfirm) {
    return (
      <div className="flex justify-end">
        <ConfirmAction
          trigger={
            <Button size="sm" variant="ghost">
              <Undo2 /> {t.payments.refund}
            </Button>
          }
          description={t.payments.refundConfirm}
          confirmLabel={t.payments.refund}
          destructive
          action={transitionPaymentAction.bind(null, { paymentId, to: "refunded" })}
          success={t.payments.updated}
        />
      </div>
    );
  }
  return null;
}
