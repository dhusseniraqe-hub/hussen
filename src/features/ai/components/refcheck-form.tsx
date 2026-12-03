"use client";

import { BadgeCheck, CircleHelp, SearchCheck, ShieldAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ReferenceCheck } from "@/lib/ai/integrity";
import { useI18n } from "@/lib/i18n/client";
import { checkReferencesAction } from "../actions";

const ICON = { verified: BadgeCheck, likely: CircleHelp, not_found: ShieldAlert, doi_not_found: ShieldAlert };

export function RefCheckForm() {
  const { t } = useI18n();
  const opsError = useOpsError();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ReferenceCheck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await checkReferencesAction({ text });
      if (!res.ok || !res.data) return setError(opsError(res.ok ? "generic" : res.error));
      setRows(res.data);
    });
  };

  return (
    <div className="grid gap-6">
      <form onSubmit={submit} className="grid gap-3">
        <FormError message={error} />
        <Label htmlFor="refs">{t.ai.refcheck.input}</Label>
        <Textarea
          id="refs"
          dir="auto"
          rows={10}
          maxLength={20000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">{t.ai.refcheck.noAi}</p>
        <div>
          <Button type="submit" disabled={pending || text.trim().length < 10}>
            <SearchCheck /> {pending ? t.ai.running : t.ai.refcheck.run}
          </Button>
        </div>
      </form>
      {rows && (
        <ol className="grid gap-3" data-testid="refcheck-results">
          {rows.map((r, i) => {
            const Icon = ICON[r.status];
            const bad = r.status === "not_found" || r.status === "doi_not_found";
            return (
              <li key={i} className="grid gap-2 rounded-lg border p-4 text-sm">
                <div className="flex items-start gap-2">
                  <Icon
                    className={bad ? "size-5 shrink-0 text-destructive" : "size-5 shrink-0 text-secondary"}
                    aria-hidden
                  />
                  <p dir="auto" className="flex-1">
                    {r.input}
                  </p>
                  <Badge variant={bad ? "destructive" : r.status === "likely" ? "outline" : "secondary"}>
                    {t.ai.refcheck.status[r.status]}
                  </Badge>
                </div>
                {r.match && (
                  <p className="ms-7 text-xs text-muted-foreground">
                    {t.ai.refcheck.match}: <bdi>{r.match.title}</bdi>
                    {r.match.year ? ` (${r.match.year})` : ""}
                    {r.match.venue ? ` — ${r.match.venue}` : ""}
                    {r.match.doi && (
                      <>
                        {" · "}
                        <a
                          className="text-secondary hover:underline"
                          href={`https://doi.org/${r.match.doi}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                        >
                          {r.match.doi}
                        </a>
                      </>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {rows && <p className="text-xs text-muted-foreground">{t.ai.refcheck.disclaimer}</p>}
    </div>
  );
}
