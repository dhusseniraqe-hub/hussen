"use client";

import { Send } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { askDocumentAction, type AIAnswer } from "../actions";
import { AIAnswerView } from "./ai-answer";

/** Question → answer pairs about one document. Each question is answered independently from the file. */
export function DocChat({ documentId }: { documentId: string }) {
  const { t } = useI18n();
  const opsError = useOpsError();
  const [question, setQuestion] = useState("");
  const [log, setLog] = useState<{ q: string; a: AIAnswer }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3) return;
    setError(null);
    startTransition(async () => {
      const res = await askDocumentAction({ documentId, question: q });
      if (!res.ok || !res.data) return setError(opsError(res.ok ? "aiFailed" : res.error));
      setLog((l) => [{ q, a: res.data! }, ...l]);
      setQuestion("");
    });
  };

  return (
    <div className="grid gap-6">
      <form onSubmit={ask} className="grid gap-3">
        <FormError message={error} />
        <Label htmlFor="doc-q">{t.ai.docs.question}</Label>
        <Textarea
          id="doc-q"
          dir="auto"
          rows={3}
          maxLength={2000}
          placeholder={t.ai.docs.questionPlaceholder}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div>
          <Button type="submit" disabled={pending || question.trim().length < 3}>
            <Send /> {pending ? t.ai.running : t.ai.docs.ask}
          </Button>
        </div>
      </form>
      {log.map((item, i) => (
        <section key={log.length - i} className="grid gap-3">
          <p dir="auto" className="rounded-lg bg-muted px-4 py-3 text-sm font-medium">
            {item.q}
          </p>
          <AIAnswerView answer={item.a} />
        </section>
      ))}
    </div>
  );
}
