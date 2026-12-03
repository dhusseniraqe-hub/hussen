"use client";

import { AlertTriangle, BadgeCheck, Copy, ExternalLink, FlaskConical, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import type { AIAnswer, AnswerSource } from "../actions";

function SourceLabel({ s }: { s: AnswerSource }) {
  const { t } = useI18n();
  return (
    <span className="grid gap-0.5">
      <span className="font-medium">
        {s.page != null ? (
          <Badge variant="secondary" className="me-2">
            {fmt(t.ai.page, { n: s.page })}
          </Badge>
        ) : null}
        <bdi>{s.title}</bdi>
        {s.year ? <span className="text-muted-foreground"> ({s.year})</span> : null}
      </span>
      {s.doi || s.url ? (
        <a
          href={s.doi ? `https://doi.org/${s.doi}` : s.url!}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-secondary hover:underline"
          dir="ltr"
        >
          {s.doi ?? s.url} <ExternalLink className="size-3" aria-hidden />
        </a>
      ) : null}
    </span>
  );
}

/** Renders an AI answer as plain text (never HTML) with its verifiable citations. */
export function AIAnswerView({ answer }: { answer: AIAnswer }) {
  const { t } = useI18n();
  const copy = async () => {
    await navigator.clipboard.writeText(answer.text);
    toast.success(t.ai.copied);
  };
  const unverified = answer.doiChecks.filter((d) => d.status === "unverified");

  return (
    <div className="grid gap-4" data-testid="ai-answer">
      {answer.testMode && (
        <Alert variant="warning">
          <FlaskConical />
          <AlertDescription>{t.ai.testMode}</AlertDescription>
        </Alert>
      )}
      {(answer.stopReason === "refusal" || answer.stopReason === "max_tokens") && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>{t.ai.stop[answer.stopReason]}</AlertDescription>
        </Alert>
      )}
      {unverified.length > 0 && (
        <Alert variant="destructive">
          <ShieldAlert />
          <AlertDescription>
            {t.ai.doiStatus.unverified}: <span dir="ltr">{unverified.map((d) => d.doi).join(", ")}</span>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">{t.ai.result}</CardTitle>
          <Button variant="ghost" size="sm" onClick={copy}>
            <Copy /> {t.ai.copy}
          </Button>
        </CardHeader>
        <CardContent>
          <div dir="auto" className="text-sm leading-7 whitespace-pre-wrap">
            {answer.text}
          </div>
        </CardContent>
      </Card>

      {(answer.cited.length > 0 || answer.sources.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.ai.cited}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            {answer.cited.length === 0 ? (
              <p className="text-muted-foreground">{t.ai.noCitations}</p>
            ) : (
              <ol className="grid gap-3">
                {answer.cited.map(({ source, quotes }) => (
                  <li key={source.id} className="grid gap-1.5 rounded-md border p-3">
                    <SourceLabel s={source} />
                    {quotes.map((q) => (
                      <blockquote key={q} dir="auto" className="border-s-2 ps-3 text-xs text-muted-foreground">
                        {q}
                      </blockquote>
                    ))}
                  </li>
                ))}
              </ol>
            )}
            {answer.sources.length > 0 && (
              <details>
                <summary className="cursor-pointer text-muted-foreground">
                  {t.ai.sourcesUsed} ({answer.sources.length})
                </summary>
                <ol className="mt-2 grid list-decimal gap-2 ps-5">
                  {answer.sources.map((s) => (
                    <li key={s.id}>
                      <SourceLabel s={s} />
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </CardContent>
        </Card>
      )}

      {answer.doiChecks.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.ai.doiChecks}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {answer.doiChecks.map((d) => (
                <li key={d.doi} className="flex flex-wrap items-center gap-2">
                  {d.status === "unverified" ? (
                    <ShieldAlert className="size-4 text-destructive" aria-hidden />
                  ) : (
                    <BadgeCheck className="size-4 text-secondary" aria-hidden />
                  )}
                  <span dir="ltr" className="font-mono text-xs">
                    {d.doi}
                  </span>
                  <Badge variant={d.status === "unverified" ? "destructive" : "secondary"}>
                    {t.ai.doiStatus[d.status]}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">{t.ai.privacy}</p>
    </div>
  );
}
