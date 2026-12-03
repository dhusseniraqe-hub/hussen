"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";

export function ErrorState({ reset, digest }: { reset?: () => void; digest?: string }) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-12 text-center"
    >
      <AlertTriangle className="size-8 text-destructive" aria-hidden />
      <p className="font-semibold">{t.common.errorTitle}</p>
      <p className="max-w-md text-sm text-muted-foreground">{t.common.errorBody}</p>
      {digest && (
        <code className="text-xs text-muted-foreground" dir="ltr">
          ref: {digest}
        </code>
      )}
      {reset && (
        <Button variant="outline" onClick={reset}>
          {t.common.retry}
        </Button>
      )}
    </div>
  );
}
