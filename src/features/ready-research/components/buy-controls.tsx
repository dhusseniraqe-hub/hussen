"use client";

import { ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { buyReadyResearchAction } from "../actions";

export function BuyReadyResearchButton({ itemId }: { itemId: string }) {
  const { t } = useI18n();
  const { pending, error, run } = useActionForm();
  return (
    <div className="grid gap-1">
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          run(() => buyReadyResearchAction({ id: itemId }), {
            onSuccess: (d) =>
              toast.success(d?.kind === "owned" ? t.readyResearch.owned : t.readyResearch.invoiceCreated),
          })
        }
      >
        <ShoppingCart /> {t.readyResearch.buy}
      </Button>
      <FormError message={error} />
    </div>
  );
}
