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
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { StaffOption } from "@/features/orders/queries";
import { useI18n } from "@/lib/i18n/client";
import { taskSchema, type TaskInput, type TaskOutput } from "@/lib/validation/operations";
import { Constants } from "@/types/database";
import { createTaskAction } from "../actions";
import type { OrderOption } from "../queries";

/** "New task" dialog. When `orderId` is given the task is linked to that order. */
export function TaskFormDialog({
  staff,
  orders,
  orderId,
  triggerVariant = "default",
}: {
  staff: StaffOption[];
  orders?: OrderOption[];
  orderId?: string;
  triggerVariant?: "default" | "outline";
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const defaults: TaskInput = {
    title: "",
    description: "",
    assignedTo: "",
    orderId: orderId ?? "",
    dueAt: "",
    priority: "normal",
  };
  const form = useForm<TaskInput, unknown, TaskOutput>({ resolver: zodResolver(taskSchema), defaultValues: defaults });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerVariant === "outline" ? "sm" : "default"}>
          <Plus /> {t.tasks.new}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.tasks.new}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit((v) =>
            run(() => createTaskAction(v), {
              success: t.tasks.created,
              onSuccess: () => {
                form.reset(defaults);
                setOpen(false);
              },
            }),
          )}
        >
          <FormError message={error} />
          <Field label={t.tasks.taskTitle} error={errors.title?.message}>
            <Input {...form.register("title")} />
          </Field>
          <Field label={t.tasks.description} error={errors.description?.message}>
            <Textarea rows={3} {...form.register("description")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.tasks.assignedTo}>
              <NativeSelect {...form.register("assignedTo")}>
                <option value="">{t.orders.unassigned}</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.tasks.priority}>
              <NativeSelect {...form.register("priority")}>
                {Constants.public.Enums.order_priority.map((p) => (
                  <option key={p} value={p}>
                    {t.orders.priorities[p]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.tasks.dueAt} error={errors.dueAt?.message}>
              <Input type="datetime-local" dir="ltr" {...form.register("dueAt")} />
            </Field>
            {!orderId && orders && (
              <Field label={t.tasks.order}>
                <NativeSelect {...form.register("orderId")}>
                  <option value="">{t.tasks.noOrder}</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
          <SubmitButton pending={pending}>{t.common.save}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
