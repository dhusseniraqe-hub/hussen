import { FlaskConical } from "lucide-react";
import { notFound } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SandboxButtons } from "@/features/portal/components/sandbox-buttons";
import { requirePortalUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { sandboxGatewayEnabled } from "@/lib/integrations/payments/sandbox";
import { createClient } from "@/lib/supabase/server";

/** Hosted-checkout simulator for the TEST-MODE gateway. 404 unless sandbox mode is enabled. */
export default async function SandboxCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; order?: string; invoice?: string }>;
}) {
  if (!sandboxGatewayEnabled()) notFound();
  const session = await requirePortalUser("/portal");
  const { t, locale } = await getI18n();
  const { ref, order, invoice } = await searchParams;
  const uuid = /^[0-9a-f-]{36}$/;
  if (!ref || !/^SBX-[0-9a-f-]{36}$/.test(ref) || !(uuid.test(order ?? "") || uuid.test(invoice ?? ""))) notFound();
  const returnTo = order && uuid.test(order) ? `/portal/orders/${order}` : "/portal/plans";
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("payments")
    .select("amount, status")
    .eq("provider_reference", ref)
    .eq("payer_profile_id", session.userId)
    .maybeSingle();
  if (!p) notFound();

  return (
    <div className="mx-auto grid max-w-md gap-4">
      <Alert variant="warning">
        <FlaskConical />
        <AlertTitle>{t.myOrders.payOnline}</AlertTitle>
        <AlertDescription>{t.myOrders.payOnlineHint}</AlertDescription>
      </Alert>
      <Card>
        <CardHeader>
          <CardTitle>SANDBOX GATEWAY</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-3xl font-bold">{formatMoney(p.amount, locale)}</p>
          <p className="font-mono text-xs text-muted-foreground" dir="ltr">
            {ref}
          </p>
          {p.status === "pending" ? (
            <SandboxButtons reference={ref} returnTo={returnTo} />
          ) : (
            <p className="text-sm">{t.payments.statuses[p.status]}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
