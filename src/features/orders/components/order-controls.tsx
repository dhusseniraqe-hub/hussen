"use client";

import { useState } from "react";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ORDER_TRANSITIONS, type OrderStatus } from "@/lib/domain/order-status";
import { useI18n } from "@/lib/i18n/client";
import { assignOrderAction, changeOrderStatusAction, updateOrderProgressAction } from "../actions";
import type { StaffOption } from "../queries";

export function StatusControl({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const { t } = useI18n();
  const next = ORDER_TRANSITIONS[status];
  const [to, setTo] = useState<OrderStatus | "">(next[0] ?? "");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const { pending, error, run } = useActionForm();

  if (next.length === 0) return <p className="text-sm text-muted-foreground">{t.orders.noTransitions}</p>;

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!to) return;
        run(() => changeOrderStatusAction({ orderId, status: to, note, cancelReason: reason }), {
          success: t.orders.statusChanged,
          onSuccess: () => {
            setNote("");
            setReason("");
          },
          errors: { validation: t.validation.required, invalid: t.ops.errors.invalid },
        });
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="new-status">{t.orders.newStatus}</Label>
        <NativeSelect id="new-status" value={to} onChange={(e) => setTo(e.target.value as OrderStatus)}>
          {next.map((s) => (
            <option key={s} value={s}>
              {t.orderStatus[s]}
            </option>
          ))}
        </NativeSelect>
      </div>
      {to === "cancelled" ? (
        <div className="grid gap-2">
          <Label htmlFor="cancel-reason">{t.orders.cancelReason}</Label>
          <Textarea id="cancel-reason" rows={2} required value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="status-note">{t.orders.statusNote}</Label>
          <Textarea id="status-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      <FormError message={error} />
      <SubmitButton pending={pending} variant={to === "cancelled" ? "destructive" : "default"}>
        {t.orders.changeStatus}
      </SubmitButton>
    </form>
  );
}

export function ProgressControl({
  orderId,
  progress,
  disabled,
}: {
  orderId: string;
  progress: number;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(progress);
  const { pending, error, run } = useActionForm();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateOrderProgressAction({ orderId, progress: value }), { success: t.common.saved });
      }}
    >
      <Label htmlFor="progress">
        {t.orders.progress}: <span className="tabular-nums">{value}%</span>
      </Label>
      <input
        id="progress"
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(Number(e.target.value))}
        className="accent-secondary"
      />
      <FormError message={error} />
      {!disabled && (
        <SubmitButton pending={pending} variant="outline" size="sm" className="w-fit" disabled={value === progress}>
          {t.orders.updateProgress}
        </SubmitButton>
      )}
    </form>
  );
}

export function AssignControl({
  orderId,
  assignedTo,
  staff,
}: {
  orderId: string;
  assignedTo: string | null;
  staff: StaffOption[];
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(assignedTo ?? "");
  const { pending, error, run } = useActionForm();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => assignOrderAction({ orderId, assignedTo: value }), { success: t.common.saved });
      }}
    >
      <Label htmlFor="assignee">{t.orders.assignedTo}</Label>
      <div className="flex gap-2">
        <NativeSelect id="assignee" value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">{t.orders.unassigned}</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
        <SubmitButton pending={pending} variant="outline" disabled={value === (assignedTo ?? "")}>
          {t.orders.assign}
        </SubmitButton>
      </div>
      <FormError message={error} />
    </form>
  );
}
