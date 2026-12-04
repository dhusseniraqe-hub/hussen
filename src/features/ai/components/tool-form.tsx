"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEXT, MIN_TEXT, type AIToolId } from "@/lib/ai/tool-defs";
import { useI18n } from "@/lib/i18n/client";
import { fmt, formatNumber } from "@/lib/i18n/format";
import { runToolAction, type AIAnswer } from "../actions";
import { AIAnswerView } from "./ai-answer";

type FieldSpec =
  | {
      name: string;
      kind: "textarea";
      label: "text" | "focus" | "objective" | "constraints";
      max: number;
      /** Minimum characters (after trimming) when the field is required; mirrors tool-defs. */
      min?: number;
      required?: boolean;
    }
  | { name: string; kind: "input"; label: "topic" | "field" | "title"; max: number }
  | {
      name: string;
      kind: "select";
      label: "length" | "level" | "from" | "to" | "kind" | "language" | "project";
      options: string[];
    };

const LANG = ["ar", "en"];
const LEVELS = ["bachelor", "master", "phd", "other"];
const lang: FieldSpec = { name: "language", kind: "select", label: "language", options: LANG };

const FORMS: Record<AIToolId, FieldSpec[]> = {
  summarize: [
    { name: "text", kind: "textarea", label: "text", max: MAX_TEXT, min: MIN_TEXT, required: true },
    { name: "length", kind: "select", label: "length", options: ["short", "medium", "detailed"] },
    lang,
  ],
  research_questions: [
    { name: "topic", kind: "input", label: "topic", max: 500 },
    { name: "field", kind: "input", label: "field", max: 200 },
    { name: "level", kind: "select", label: "level", options: LEVELS },
    lang,
  ],
  gap_explorer: [{ name: "topic", kind: "input", label: "topic", max: 300 }, lang],
  translate: [
    { name: "text", kind: "textarea", label: "text", max: MAX_TEXT, required: true },
    { name: "from", kind: "select", label: "from", options: ["ar", "en", "ku"] },
    { name: "to", kind: "select", label: "to", options: ["en", "ar", "ku"] },
  ],
  proofread: [
    { name: "text", kind: "textarea", label: "text", max: MAX_TEXT, min: MIN_TEXT, required: true },
    { name: "language", kind: "select", label: "language", options: LANG },
  ],
  keywords: [{ name: "text", kind: "textarea", label: "text", max: 8000, min: MIN_TEXT, required: true }, lang],
  literature_review: [
    { name: "projectId", kind: "select", label: "project", options: [] },
    { name: "focus", kind: "textarea", label: "focus", max: 500 },
    lang,
  ],
  methodology: [
    { name: "topic", kind: "input", label: "topic", max: 500 },
    { name: "objective", kind: "textarea", label: "objective", max: 2000 },
    { name: "constraints", kind: "textarea", label: "constraints", max: 1000 },
    lang,
  ],
  outline: [
    { name: "title", kind: "input", label: "title", max: 300 },
    { name: "kind", kind: "select", label: "kind", options: ["thesis", "paper", "report", "proposal"] },
    { name: "level", kind: "select", label: "level", options: LEVELS },
    lang,
  ],
};

export function ToolForm({
  tool,
  projects,
  defaultLanguage,
}: {
  tool: AIToolId;
  projects: { id: string; title: string }[];
  defaultLanguage: "ar" | "en";
}) {
  const { t, locale } = useI18n();
  const opsError = useOpsError();
  const spec = FORMS[tool];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      spec.map((f) => [
        f.name,
        f.kind === "select"
          ? f.name === "language"
            ? defaultLanguage
            : f.name === "projectId"
              ? ""
              : f.options[0]!
          : "",
      ]),
    ),
  );
  const [answer, setAnswer] = useState<AIAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const optionLabel = (f: Extract<FieldSpec, { kind: "select" }>, o: string): string => {
    const F = t.ai.fields;
    switch (f.label) {
      case "length":
        return F.lengths[o as keyof typeof F.lengths];
      case "level":
        return t.ai.levels[o as keyof typeof t.ai.levels];
      case "kind":
        return F.kinds[o as keyof typeof F.kinds];
      default:
        return t.ai.languages[o as keyof typeof t.ai.languages];
    }
  };
  const label = (f: FieldSpec) => (f.label === "language" ? t.ai.language : t.ai.fields[f.label]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Say exactly what is wrong instead of a generic "fix the highlighted fields".
    for (const f of spec) {
      if (f.kind !== "textarea" || !f.required) continue;
      const n = values[f.name]!.trim().length;
      if (n === 0) return setError(t.validation.required);
      if (f.min && n < f.min) return setError(fmt(t.ai.fields.textTooShort, { min: formatNumber(f.min, locale) }));
    }
    startTransition(async () => {
      const res = await runToolAction({ tool, input: values });
      if (!res.ok || !res.data) return setError(opsError(res.ok ? "aiFailed" : res.error));
      setAnswer(res.data);
    });
  };

  return (
    <div className="grid gap-6">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <FormError message={error} />
        {spec.map((f) => {
          const id = `ai-${f.name}`;
          const set = (v: string) => setValues((s) => ({ ...s, [f.name]: v }));
          return (
            <div key={f.name} className="grid gap-2">
              <Label htmlFor={id}>{label(f)}</Label>
              {f.kind === "textarea" ? (
                <>
                  <Textarea
                    id={id}
                    dir="auto"
                    rows={f.max > 2000 ? 10 : 3}
                    maxLength={f.max}
                    required={f.required}
                    value={values[f.name]}
                    onChange={(e) => set(e.target.value)}
                  />
                  {f.max > 2000 && (
                    <span className="text-xs text-muted-foreground">
                      {f.min && f.min > 1
                        ? fmt(t.ai.fields.textHintRange, {
                            min: formatNumber(f.min, locale),
                            n: formatNumber(f.max, locale),
                          })
                        : fmt(t.ai.fields.textHint, { n: formatNumber(f.max, locale) })}{" "}
                      · {formatNumber(values[f.name]!.length, locale)}
                    </span>
                  )}
                </>
              ) : f.kind === "input" ? (
                <Input
                  id={id}
                  dir="auto"
                  maxLength={f.max}
                  value={values[f.name]}
                  onChange={(e) => set(e.target.value)}
                />
              ) : (
                <NativeSelect id={id} value={values[f.name]} onChange={(e) => set(e.target.value)}>
                  {f.name === "projectId" ? (
                    <>
                      <option value="">{t.ai.fields.allReferences}</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </>
                  ) : (
                    f.options.map((o) => (
                      <option key={o} value={o}>
                        {optionLabel(f, o)}
                      </option>
                    ))
                  )}
                </NativeSelect>
              )}
            </div>
          );
        })}
        <div>
          <Button type="submit" disabled={pending}>
            <Sparkles /> {pending ? t.ai.running : t.ai.run}
          </Button>
        </div>
      </form>
      {pending && (
        <p role="status" className="animate-pulse text-sm text-muted-foreground">
          {t.ai.running}
        </p>
      )}
      {answer && !pending && <AIAnswerView answer={answer} />}
    </div>
  );
}
