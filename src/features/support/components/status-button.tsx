"use client";

import { CheckCircle2, RotateCcw } from "lucide-react";
import { FormError } from "@/components/forms/form-error";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { setSupportStatusAction } from "../actions";

export function SupportStatusButton({ conversationId, status }: { conversationId: string; status: "open" | "closed" }) {
  const { t } = useI18n();
  const { pending, error, run } = useActionForm();
  const next = status === "open" ? "closed" : "open";
  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => run(() => setSupportStatusAction({ conversationId, status: next }), { success: t.common.saved })}
      >
        {next === "closed" ? <CheckCircle2 /> : <RotateCcw />}
        {next === "closed" ? t.support.inbox.close : t.support.inbox.reopen}
      </Button>
      <FormError message={error} />
    </div>
  );
}
