"use client";

import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { inputResolver } from "@/lib/forms/resolver";
import { useI18n } from "@/lib/i18n/client";
import {
  READY_RESEARCH_LANGUAGES,
  readyResearchSchema,
  type ReadyResearchInput,
} from "@/lib/validation/ready-research";
import { Constants } from "@/types/database";
import { saveReadyResearchAction } from "../actions";

export function ReadyResearchForm({ itemId, initial }: { itemId?: string; initial?: Partial<ReadyResearchInput> }) {
  const { t } = useI18n();
  const rr = t.readyResearch;
  const form = useForm<ReadyResearchInput>({
    resolver: inputResolver(readyResearchSchema),
    defaultValues: {
      title: "",
      field: "",
      academicLevel: "",
      language: "ar",
      pages: "",
      summary: "",
      tableOfContents: "",
      price: "",
      ...initial,
    },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    run(() => saveReadyResearchAction(itemId ?? null, values), {
      success: t.common.saved,
      redirectTo: (d) => (itemId ? undefined : `/admin/ready-research/${d?.id}`),
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={error} />
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <Field label={rr.fields.title} error={errors.title?.message} className="sm:col-span-2">
          <Input {...form.register("title")} />
        </Field>
        <Field label={rr.fields.field} error={errors.field?.message}>
          <Input {...form.register("field")} />
        </Field>
        <Field label={rr.fields.academicLevel}>
          <NativeSelect {...form.register("academicLevel")}>
            <option value="">{rr.anyLevel}</option>
            {Constants.public.Enums.academic_level.map((l) => (
              <option key={l} value={l}>
                {t.academicLevels[l]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={rr.fields.language}>
          <NativeSelect {...form.register("language")}>
            {READY_RESEARCH_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {rr.languages[l]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={rr.fields.pages} error={errors.pages?.message}>
          <Input type="number" min={1} max={2000} dir="ltr" {...form.register("pages")} />
        </Field>
        <Field label={rr.fields.price} error={errors.price?.message}>
          <Input type="number" min={250} step={250} dir="ltr" {...form.register("price")} />
        </Field>
        <Field
          label={rr.fields.summary}
          description={rr.fields.summaryHint}
          error={errors.summary?.message}
          className="sm:col-span-2"
        >
          <Textarea rows={5} {...form.register("summary")} />
        </Field>
        <Field
          label={rr.fields.tableOfContents}
          description={rr.fields.tableOfContentsHint}
          error={errors.tableOfContents?.message}
          className="sm:col-span-2"
        >
          <Textarea rows={8} {...form.register("tableOfContents")} />
        </Field>
      </fieldset>
      <div>
        <SubmitButton pending={pending}>{pending ? t.common.saving : t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
