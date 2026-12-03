"use client";

import { Paperclip } from "lucide-react";
import Link from "next/link";
import { PaymentStatusBadge } from "@/components/data/badges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { Enums } from "@/types/database";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { PaymentActions } from "./payment-actions";

export type PaymentLine = {
  id: string;
  payment_number: string | null;
  amount: number;
  method: Enums<"payment_method">;
  purpose: Enums<"payment_purpose">;
  status: Enums<"payment_status">;
  paid_at: string | null;
  provider_reference: string | null;
  receipt_document_id: string | null;
  created_at: string;
  customer_name?: string;
  customer_id?: string | null;
  order_number?: string | null;
  order_id?: string | null;
};

export function PaymentsTable({
  payments,
  canConfirm,
  canWrite,
  showContext = false,
  canAttach = false,
}: {
  payments: PaymentLine[];
  canConfirm: boolean;
  canWrite: boolean;
  showContext?: boolean;
  canAttach?: boolean;
}) {
  const { t, locale } = useI18n();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.payments.number}</TableHead>
          {showContext && <TableHead>{t.orders.customer}</TableHead>}
          {showContext && <TableHead>{t.invoices.order}</TableHead>}
          <TableHead>{t.payments.amount}</TableHead>
          <TableHead>{t.payments.method}</TableHead>
          <TableHead>{t.payments.purpose}</TableHead>
          <TableHead>{t.payments.paidAt}</TableHead>
          <TableHead>{t.payments.status}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {payments.map((p) => (
          <TableRow key={p.id} className={p.status === "cancelled" || p.status === "failed" ? "opacity-60" : ""}>
            <TableCell className="font-mono text-xs whitespace-nowrap" dir="ltr">
              {p.payment_number}
              {p.provider_reference && <span className="block text-muted-foreground">{p.provider_reference}</span>}
            </TableCell>
            {showContext && (
              <TableCell>
                {p.customer_id ? (
                  <Link href={`/admin/customers/${p.customer_id}`} className="hover:underline">
                    {p.customer_name}
                  </Link>
                ) : (
                  "—"
                )}
              </TableCell>
            )}
            {showContext && (
              <TableCell className="font-mono text-xs" dir="ltr">
                {p.order_id ? (
                  <Link href={`/admin/orders/${p.order_id}`} className="hover:underline">
                    {p.order_number}
                  </Link>
                ) : (
                  "—"
                )}
              </TableCell>
            )}
            <TableCell className="font-medium whitespace-nowrap">{formatMoney(p.amount, locale)}</TableCell>
            <TableCell>{t.payments.methods[p.method]}</TableCell>
            <TableCell>{t.payments.purposes[p.purpose]}</TableCell>
            <TableCell className="whitespace-nowrap">{formatDate(p.paid_at ?? p.created_at, locale)}</TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <PaymentStatusBadge status={p.status} />
                {p.receipt_document_id && (
                  <a
                    href={`/admin/documents/${p.receipt_document_id}`}
                    aria-label={t.payments.viewReceipt}
                    title={t.payments.viewReceipt}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Paperclip className="size-4" />
                  </a>
                )}
              </div>
            </TableCell>
            <TableCell>
              {canAttach && !p.receipt_document_id && p.status !== "cancelled" && p.status !== "failed" && (
                <DocumentUploader
                  triggerVariant="ghost"
                  triggerLabel={t.payments.attachReceipt}
                  preset={{
                    paymentId: p.id,
                    orderId: p.order_id ?? undefined,
                    customerId: p.customer_id ?? undefined,
                    category: "receipt",
                    title: `${t.payments.receipt} ${p.payment_number ?? ""}`.trim(),
                  }}
                />
              )}
              <PaymentActions paymentId={p.id} status={p.status} canConfirm={canConfirm} canWrite={canWrite} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
