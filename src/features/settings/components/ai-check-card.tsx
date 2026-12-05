"use client";

import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/forms/form-error";
import { useActionForm } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { checkAIConnectionAction, type AICheckResult } from "../ai-check";

export function AICheckCard({
  mode,
  model,
  fingerprint,
}: {
  mode: "claude" | "test" | "disabled";
  model: string | null;
  fingerprint: string | null;
}) {
  const { t } = useI18n();
  const a = t.settings.aiCheck;
  const { pending, error, run } = useActionForm();
  const [result, setResult] = useState<AICheckResult | null>(null);
  const hints = a.hints as Record<string, string>;
  const check = result?.check;
  const hint =
    check && !check.ok
      ? check.stage === "generate"
        ? /credit|billing|balance/i.test(check.message)
          ? hints.credit
          : (hints[`gen_${check.type}`] ?? null)
        : (hints[String(check.status)] ?? hints[check.type] ?? null)
      : null;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>{a.title}</CardTitle>
        <CardDescription>{a.subtitle}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
          <dt className="text-muted-foreground">{a.mode}</dt>
          <dd>{a.modes[mode]}</dd>
          {model && (
            <>
              <dt className="text-muted-foreground">{a.model}</dt>
              <dd dir="ltr" className="text-start">
                {model}
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">{a.key}</dt>
          <dd dir="ltr" className="text-start font-mono">
            {fingerprint ?? a.noKey}
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">{a.keyHint}</p>
        <div>
          <Button
            variant="outline"
            disabled={pending || mode !== "claude"}
            onClick={() => run(() => checkAIConnectionAction(), { onSuccess: (d) => setResult(d ?? null) })}
          >
            <PlugZap /> {pending ? a.checking : a.check}
          </Button>
        </div>
        <FormError message={error} />
        {check?.ok && (
          <Alert variant="success">
            <AlertDescription className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-secondary" aria-hidden /> {fmt(a.ok, { model: check.model })}
            </AlertDescription>
          </Alert>
        )}
        {check && !check.ok && (
          <Alert variant="destructive">
            <AlertDescription className="grid gap-1">
              <span className="flex items-center gap-2 font-medium">
                <CircleAlert className="size-4" aria-hidden />{" "}
                {check.stage === "generate" ? a.failedGenerate : a.failed}
              </span>
              <span dir="ltr" className="text-start font-mono text-xs">
                {check.status ?? "—"} · {check.type} · {check.message}
              </span>
              {hint && <span>{hint}</span>}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
