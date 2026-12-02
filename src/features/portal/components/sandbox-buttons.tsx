"use client";

import { useActionForm } from "@/components/forms/use-action-form";
import { FormError } from "@/components/forms/form-error";
import { Button } from "@/components/ui/button";
import { completeSandboxCheckoutAction } from "../payment-actions";

export function SandboxButtons({ reference, orderId }: { reference: string; orderId: string }) {
  const { pending, error, run } = useActionForm();
  const go = (outcome: "confirmed" | "failed") =>
    run(() => completeSandboxCheckoutAction({ reference, outcome }), { redirectTo: () => `/portal/orders/${orderId}` });
  return (
    <div className="grid gap-2">
      <FormError message={error} />
      <div className="flex gap-2" dir="ltr">
        <Button disabled={pending} onClick={() => go("confirmed")}>
          Approve (test)
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => go("failed")}>
          Decline (test)
        </Button>
      </div>
    </div>
  );
}
