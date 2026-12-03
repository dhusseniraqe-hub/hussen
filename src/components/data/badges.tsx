"use client";

import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/types/database";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

// Status colours carry meaning together with the text label (never colour alone).
const ORDER_STATUS_STYLE: Record<Enums<"order_status">, string> = {
  new: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  quotation: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  awaiting_payment: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  in_progress: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  under_review: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  revision: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  ready_for_delivery: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  cancelled: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

export function OrderStatusBadge({ status }: { status: Enums<"order_status"> }) {
  const { t } = useI18n();
  return <Badge className={cn("border-transparent", ORDER_STATUS_STYLE[status])}>{t.orderStatus[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Enums<"order_priority"> }) {
  const { t } = useI18n();
  if (priority === "normal") return <span className="text-sm text-muted-foreground">{t.orders.priorities.normal}</span>;
  return (
    <Badge variant={priority === "urgent" ? "destructive" : priority === "high" ? "accent" : "muted"}>
      {priority === "urgent" && <AlertTriangle aria-hidden />}
      {t.orders.priorities[priority]}
    </Badge>
  );
}

const TASK_STATUS_VARIANT: Record<
  Enums<"task_status">,
  "muted" | "secondary" | "accent" | "destructive" | "outline"
> = {
  todo: "outline",
  in_progress: "secondary",
  blocked: "accent",
  done: "muted",
  cancelled: "destructive",
};

export function TaskStatusBadge({ status }: { status: Enums<"task_status"> }) {
  const { t } = useI18n();
  return <Badge variant={TASK_STATUS_VARIANT[status]}>{t.tasks.statuses[status]}</Badge>;
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <div className="flex items-center gap-2" title={label}>
      <div
        className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div className="h-full rounded-full bg-secondary" style={{ width: `${value}%` }} />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">{value}%</span>
    </div>
  );
}

const INVOICE_VARIANT: Record<Enums<"invoice_status">, "muted" | "secondary" | "accent" | "destructive" | "outline"> = {
  draft: "outline",
  issued: "accent",
  partially_paid: "accent",
  paid: "secondary",
  void: "muted",
};

export function InvoiceStatusBadge({ status }: { status: Enums<"invoice_status"> }) {
  const { t } = useI18n();
  return <Badge variant={INVOICE_VARIANT[status]}>{t.invoices.statuses[status]}</Badge>;
}

const PAYMENT_VARIANT: Record<Enums<"payment_status">, "muted" | "secondary" | "accent" | "destructive" | "outline"> = {
  pending: "accent",
  confirmed: "secondary",
  failed: "destructive",
  cancelled: "muted",
  refunded: "outline",
};

export function PaymentStatusBadge({ status }: { status: Enums<"payment_status"> }) {
  const { t } = useI18n();
  return <Badge variant={PAYMENT_VARIANT[status]}>{t.payments.statuses[status]}</Badge>;
}

const SCAN_VARIANT: Record<Enums<"scan_status">, "muted" | "secondary" | "accent" | "destructive" | "outline"> = {
  pending: "accent",
  clean: "secondary",
  infected: "destructive",
  error: "destructive",
  skipped: "outline",
};

export function ScanBadge({ status }: { status: Enums<"scan_status"> }) {
  const { t } = useI18n();
  return (
    <Badge variant={SCAN_VARIANT[status]} title={status === "skipped" ? t.documents.scanSkippedHint : undefined}>
      {t.documents.scanStatuses[status]}
    </Badge>
  );
}
