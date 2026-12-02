"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { StaffOption } from "@/features/orders/queries";
import type { OrderOption } from "@/features/tasks/queries";
import { useI18n } from "@/lib/i18n/client";
import { calendarEventSchema, type CalendarEventInput, type CalendarEventOutput } from "@/lib/validation/finance";
import { Constants } from "@/types/database";
import { createEventAction } from "../actions";

export function EventDialog({ day, staff, orders }: { day: string; staff: StaffOption[]; orders: OrderOption[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const defaults: CalendarEventInput = {
    title: "",
    type: "consultation",
    startsAt: `${day}T10:00`,
    endsAt: `${day}T11:00`,
    allDay: false,
    description: "",
    orderId: "",
    assignedTo: "",
  };
  const form = useForm<CalendarEventInput, unknown, CalendarEventOutput>({
    resolver: zodResolver(calendarEventSchema),
    defaultValues: defaults,
  });
  const allDay = useWatch({ control: form.control, name: "allDay" });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset(defaults);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t.calendar.newEvent}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.calendar.newEvent}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit((v) =>
            run(() => createEventAction(v), { success: t.calendar.created, onSuccess: () => setOpen(false) }),
          )}
        >
          <div className="sm:col-span-2">
            <FormError message={error} />
          </div>
          <Field label={t.calendar.eventTitle} error={errors.title?.message} className="sm:col-span-2">
            <Input {...form.register("title")} />
          </Field>
          <Field label={t.calendar.type}>
            <NativeSelect {...form.register("type")}>
              {Constants.public.Enums.calendar_event_type.map((c) => (
                <option key={c} value={c}>
                  {t.calendar.types[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex items-end pb-2">
            <Label className="font-normal">
              <input type="checkbox" className="size-4 accent-secondary" {...form.register("allDay")} />
              {t.calendar.allDay}
            </Label>
          </div>
          <Field label={t.calendar.startsAt} error={errors.startsAt?.message}>
            <Input type={allDay ? "date" : "datetime-local"} dir="ltr" {...form.register("startsAt")} />
          </Field>
          <Field label={t.calendar.endsAt} error={errors.endsAt?.message}>
            <Input type={allDay ? "date" : "datetime-local"} dir="ltr" {...form.register("endsAt")} />
          </Field>
          <Field label={t.calendar.order}>
            <NativeSelect {...form.register("orderId")}>
              <option value="">{t.tasks.noOrder}</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.calendar.assignedTo}>
            <NativeSelect {...form.register("assignedTo")}>
              <option value="">{t.orders.unassigned}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t.calendar.description} className="sm:col-span-2">
            <Textarea rows={2} {...form.register("description")} />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton pending={pending}>{t.common.save}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
