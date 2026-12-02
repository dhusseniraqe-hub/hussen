"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { projectSchema, type ProjectInput, type ProjectOutput } from "@/lib/validation/research";
import { createProjectAction } from "../actions";

export function ProjectDialog() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const form = useForm<ProjectInput, unknown, ProjectOutput>({
    resolver: zodResolver(projectSchema),
    defaultValues: { title: "", field: "", description: "" },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t.workspace.new}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.workspace.new}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit((v) =>
            run(() => createProjectAction(v), {
              success: t.workspace.created,
              onSuccess: () => {
                setOpen(false);
                form.reset();
              },
            }),
          )}
        >
          <FormError message={error} />
          <Field label={t.workspace.projectTitle} error={errors.title?.message}>
            <Input {...form.register("title")} />
          </Field>
          <Field label={t.workspace.field} error={errors.field?.message}>
            <Input {...form.register("field")} />
          </Field>
          <Field label={t.workspace.description} error={errors.description?.message}>
            <Textarea rows={3} {...form.register("description")} />
          </Field>
          <SubmitButton pending={pending}>{t.common.save}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
