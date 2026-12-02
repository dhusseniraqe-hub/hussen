"use client";

import { Link2, Unlink } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/client";
import { linkPortalAccountAction, unlinkPortalAccountAction } from "../actions";

export function PortalLink({
  customerId,
  linked,
  canEdit,
}: {
  customerId: string;
  linked: { full_name: string; email: string | null } | null;
  canEdit: boolean;
}) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const { pending, error, run } = useActionForm();

  if (linked) {
    return (
      <div className="grid gap-3">
        <p className="flex items-center gap-2 text-sm">
          <Link2 className="size-4 text-secondary" aria-hidden /> {t.customers.portalLinked}
        </p>
        <p className="text-sm">
          {linked.full_name} · <span dir="ltr">{linked.email}</span>
        </p>
        {canEdit && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            className="w-fit"
            onClick={() => run(() => unlinkPortalAccountAction(customerId), { success: t.common.saved })}
          >
            <Unlink /> {t.customers.unlink}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">{t.customers.portalNotLinked}</p>
      {canEdit && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => linkPortalAccountAction({ customerId, email }), {
              success: t.common.saved,
              errors: { notFound: t.customers.linkNotFound, validation: t.validation.email },
            });
          }}
        >
          <Label htmlFor="link-email">{t.customers.linkByEmail}</Label>
          <div className="flex gap-2">
            <Input id="link-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
            <SubmitButton pending={pending} variant="secondary">
              {t.customers.link}
            </SubmitButton>
          </div>
          <p className="text-xs text-muted-foreground">{t.customers.linkHint}</p>
          <FormError message={error} />
        </form>
      )}
    </div>
  );
}
