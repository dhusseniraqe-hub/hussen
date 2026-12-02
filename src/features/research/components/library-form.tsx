"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, Trash2 } from "lucide-react";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/data/confirm-action";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm, useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { librarySourceSchema, type LibrarySourceInput, type LibrarySourceOutput } from "@/lib/validation/research";
import { Constants } from "@/types/database";
import { deleteLibrarySourceAction, lookupDoiAction, saveLibrarySourceAction } from "../actions";

export function LibraryForm({
  sourceId,
  initial,
  readOnly,
}: {
  sourceId?: string;
  initial?: LibrarySourceInput;
  readOnly: boolean;
}) {
  const { t } = useI18n();
  const opsError = useOpsError();
  const form = useForm<LibrarySourceInput, unknown, LibrarySourceOutput>({
    resolver: zodResolver(librarySourceSchema),
    defaultValues: initial ?? {
      title: "",
      authors: "",
      year: "",
      journal: "",
      publisher: "",
      volume: "",
      issue: "",
      pages: "",
      doi: "",
      url: "",
      abstract: "",
      keywords: "",
      tags: "",
      license: "",
      specialization: "",
      sourceType: "article",
      visibility: "internal",
    },
  });
  const { pending, error, run } = useActionForm(form);
  const [looking, startLookup] = useTransition();
  const { errors } = form.formState;

  const lookup = () =>
    startLookup(async () => {
      const res = await lookupDoiAction(String(form.getValues("doi") ?? ""));
      if (!res.ok || !res.data)
        return void toast.error(
          res.ok ? opsError("generic") : res.error === "notVerifiable" ? t.library.doiNotFound : opsError(res.error),
        );
      const w = res.data;
      const set = (k: keyof LibrarySourceInput, v: string | null | undefined) =>
        form.setValue(k, (v ?? "") as never, { shouldDirty: true });
      set("title", w.title);
      set("authors", w.authors.map((a) => a.literal ?? [a.family, a.given].filter(Boolean).join(", ")).join("; "));
      set("year", w.year ? String(w.year) : "");
      set("journal", w.venue);
      set("publisher", w.publisher);
      set("volume", w.volume);
      set("issue", w.issue);
      set("pages", w.pages);
      set("doi", w.doi);
      set("url", w.url);
      set("abstract", w.abstract);
    });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((v) =>
        run(() => saveLibrarySourceAction(sourceId ?? null, v), {
          success: t.common.saved,
          redirectTo: () => "/admin/library",
          errors: { duplicate: t.library.duplicate },
        }),
      )}
    >
      <FormError message={error} />
      <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t.library.doi}
          description={t.library.lookupHint}
          error={errors.doi?.message}
          className="sm:col-span-2"
        >
          <div className="flex gap-2">
            <Input dir="ltr" placeholder="10.xxxx/…" {...form.register("doi")} />
            {!readOnly && (
              <Button type="button" variant="outline" onClick={lookup} disabled={looking}>
                <Download /> {t.library.lookupDoi}
              </Button>
            )}
          </div>
        </Field>
        <Field label={t.library.sourceTitle} error={errors.title?.message} className="sm:col-span-2">
          <Input dir="auto" {...form.register("title")} />
        </Field>
        <Field label={t.library.authors} description={t.library.authorsHint} className="sm:col-span-2">
          <Input dir="auto" {...form.register("authors")} />
        </Field>
        <Field label={t.library.year} error={errors.year?.message}>
          <Input type="number" dir="ltr" {...form.register("year")} />
        </Field>
        <Field label={t.library.type}>
          <NativeSelect {...form.register("sourceType")}>
            {Constants.public.Enums.source_type.map((s) => (
              <option key={s} value={s}>
                {(t.research.types as Record<string, string>)[s] ?? s}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.library.journal}>
          <Input dir="auto" {...form.register("journal")} />
        </Field>
        <Field label={t.library.publisher}>
          <Input dir="auto" {...form.register("publisher")} />
        </Field>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <Field label="Vol.">
            <Input dir="ltr" {...form.register("volume")} />
          </Field>
          <Field label="No.">
            <Input dir="ltr" {...form.register("issue")} />
          </Field>
          <Field label="pp.">
            <Input dir="ltr" {...form.register("pages")} />
          </Field>
        </div>
        <Field label={t.library.url} error={errors.url?.message} className="sm:col-span-2">
          <Input dir="ltr" {...form.register("url")} />
        </Field>
        <Field label={t.library.abstract} className="sm:col-span-2">
          <Textarea rows={5} dir="auto" {...form.register("abstract")} />
        </Field>
        <Field label={t.library.keywords}>
          <Input dir="auto" {...form.register("keywords")} />
        </Field>
        <Field label={t.library.tags}>
          <Input dir="auto" {...form.register("tags")} />
        </Field>
        <Field label={t.library.specialization}>
          <Input dir="auto" {...form.register("specialization")} />
        </Field>
        <Field label={t.library.license}>
          <Input dir="ltr" placeholder="CC BY 4.0" {...form.register("license")} />
        </Field>
        <Field label={t.library.visibility}>
          <NativeSelect {...form.register("visibility")}>
            {Constants.public.Enums.source_visibility.map((v) => (
              <option key={v} value={v}>
                {t.library.visibilities[v]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </fieldset>
      {!readOnly && (
        <div className="flex flex-wrap justify-between gap-2">
          <SubmitButton pending={pending}>{t.common.save}</SubmitButton>
          {sourceId && (
            <ConfirmAction
              trigger={
                <Button type="button" variant="ghost">
                  <Trash2 className="text-destructive" /> {t.ops.delete}
                </Button>
              }
              description={t.ops.confirmDelete}
              confirmLabel={t.ops.delete}
              destructive
              action={deleteLibrarySourceAction.bind(null, sourceId)}
              success={t.common.saved}
              redirectTo="/admin/library"
            />
          )}
        </div>
      )}
    </form>
  );
}
