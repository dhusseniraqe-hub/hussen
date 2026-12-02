"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/forms/field";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/i18n/format";
import { orderItemSchema, type OrderItemInput, type OrderItemOutput } from "@/lib/validation/operations";
import type { Tables } from "@/types/database";
import { addOrderItemAction, deleteOrderItemAction, syncOrderPriceAction } from "../actions";

export function OrderItems({
  orderId,
  items,
  price,
  canEdit,
}: {
  orderId: string;
  items: Tables<"order_items">[];
  price: number;
  canEdit: boolean;
}) {
  const { t, locale } = useI18n();
  const form = useForm<OrderItemInput, unknown, OrderItemOutput>({
    resolver: zodResolver(orderItemSchema),
    defaultValues: { orderId, description: "", quantity: "1", unitPrice: "" },
  });
  const { pending, error, run } = useActionForm(form);
  const { errors } = form.formState;
  const sum = items.reduce((s, i) => s + Number(i.line_total), 0);

  return (
    <div className="grid gap-4">
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.orders.noItems}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.orders.itemDescription}</TableHead>
              <TableHead>{t.orders.quantity}</TableHead>
              <TableHead>{t.orders.unitPrice}</TableHead>
              <TableHead>{t.orders.lineTotal}</TableHead>
              {canEdit && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.description}</TableCell>
                <TableCell className="tabular-nums">{Number(i.quantity)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatMoney(i.unit_price, locale)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatMoney(i.line_total, locale)}</TableCell>
                {canEdit && (
                  <TableCell className="text-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={pending}
                      aria-label={`${t.ops.delete} — ${i.description}`}
                      onClick={() => run(() => deleteOrderItemAction(i.id, orderId), { success: t.common.saved })}
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3} className="font-medium">
                {t.orders.total}
              </TableCell>
              <TableCell className="font-semibold whitespace-nowrap">{formatMoney(sum, locale)}</TableCell>
              {canEdit && <TableCell />}
            </TableRow>
          </TableFooter>
        </Table>
      )}

      {canEdit && items.length > 0 && sum !== price && (
        <Button
          variant="outline"
          className="w-fit"
          disabled={pending}
          onClick={() => run(() => syncOrderPriceAction(orderId), { success: t.common.saved })}
        >
          <RefreshCw /> {t.orders.syncPrice} ({formatMoney(sum, locale)})
        </Button>
      )}

      {canEdit && (
        <form
          noValidate
          className="grid items-end gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_6rem_9rem_auto]"
          onSubmit={form.handleSubmit((v) =>
            run(() => addOrderItemAction(v), {
              success: t.common.saved,
              onSuccess: () => form.reset({ orderId, description: "", quantity: "1", unitPrice: "" }),
            }),
          )}
        >
          <Field label={t.orders.itemDescription} error={errors.description?.message}>
            <Input {...form.register("description")} />
          </Field>
          <Field label={t.orders.quantity} error={errors.quantity?.message}>
            <Input type="number" min={0} step="0.5" dir="ltr" {...form.register("quantity")} />
          </Field>
          <Field label={t.orders.unitPrice} error={errors.unitPrice?.message}>
            <Input type="number" min={0} step={250} dir="ltr" {...form.register("unitPrice")} />
          </Field>
          <SubmitButton pending={pending} variant="secondary">
            <Plus /> {t.orders.addItem}
          </SubmitButton>
          <div className="sm:col-span-4">
            <FormError message={error} />
          </div>
        </form>
      )}
    </div>
  );
}
