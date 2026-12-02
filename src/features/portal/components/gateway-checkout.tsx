"use client";

import { FlaskConical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { startSandboxCheckoutAction } from "../payment-actions";

/** Only rendered when the server reports the sandbox gateway is enabled (never in production builds). */
export function GatewayCheckout({ orderId, amount }: { orderId: string; amount: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const [pending, startTransition] = useTransition();
  return (
    <div className="grid gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await startSandboxCheckoutAction({ orderId, amount });
            if (!res.ok || !res.data) return void toast.error(opsError(res.ok ? "generic" : res.error));
            router.push(res.data.redirectTo);
          })
        }
      >
        <FlaskConical /> {t.myOrders.payOnline} · {formatMoney(amount, locale)}
      </Button>
      <p className="text-xs text-muted-foreground">{t.myOrders.payOnlineHint}</p>
    </div>
  );
}
