import { CheckCircle2, Clock, Download, LogIn, Receipt } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SubscriptionPayDialog } from "@/features/subscriptions/components/plan-controls";
import type { SessionContext } from "@/lib/auth/session";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { fmt, formatMoney } from "@/lib/i18n/format";
import { myReadyResearchState } from "../queries";
import { BuyReadyResearchButton } from "./buy-controls";

/** Buy / pay / download, depending on who is looking. */
export async function PurchasePanel({
  itemId,
  session,
  t,
  locale,
}: {
  itemId: string;
  session: SessionContext | null;
  t: Dictionary;
  locale: Locale;
}) {
  const rr = t.readyResearch;
  if (!session) {
    return (
      <Button asChild size="lg">
        <Link href={`/login?next=${encodeURIComponent(`/ready-research/${itemId}`)}`}>
          <LogIn /> {rr.buyLogin}
        </Link>
      </Button>
    );
  }
  if (!session.can("portal.access")) {
    // Staff: manage the item from the admin instead.
    return session.can("services.manage") ? (
      <Button asChild variant="outline">
        <Link href={`/admin/ready-research/${itemId}`}>{rr.details}</Link>
      </Button>
    ) : null;
  }

  const state = await myReadyResearchState(itemId, session.userId);
  if (state.owned) {
    return (
      <div className="grid gap-3">
        <p className="flex items-center gap-2 font-medium text-secondary">
          <CheckCircle2 className="size-5" aria-hidden /> {rr.owned}
        </p>
        <Button asChild size="lg">
          <a href={`/portal/ready-research/${itemId}/download`}>
            <Download /> {rr.download}
          </a>
        </Button>
      </div>
    );
  }
  if (state.invoice) {
    const inv = state.invoice;
    return (
      <Alert variant="warning">
        <Receipt />
        <AlertTitle>{fmt(rr.openInvoice, { number: inv.invoice_number ?? "" })}</AlertTitle>
        <AlertDescription className="grid gap-3">
          <span>{fmt(rr.openInvoiceBody, { amount: formatMoney(inv.balance, locale) })}</span>
          {inv.pending > 0 ? (
            <span className="flex items-center gap-2 font-medium">
              <Clock className="size-4" aria-hidden /> {rr.pendingConfirm}
            </span>
          ) : (
            <span>
              <SubscriptionPayDialog invoiceId={inv.id} kind="readyResearch" />
            </span>
          )}
        </AlertDescription>
      </Alert>
    );
  }
  return <BuyReadyResearchButton itemId={itemId} />;
}
