import { z } from "zod";
import { Constants } from "@/types/database";

const E = Constants.public.Enums;

const positiveMoney = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, "") || NaN)))
  .refine((v) => Number.isFinite(v) && v > 0 && v <= 999_999_999_999, "number");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => v || null);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "required");
const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "required")
  .transform((v) => v || null);

// ----------------------------------------------------------------- invoices
export const createInvoiceSchema = z.object({
  orderId: z.uuid(),
  dueDate: optionalDate,
  notes: optionalText(2000),
});

// ----------------------------------------------------------------- payments
/** Methods staff can record by hand in Phase 3 (gateways arrive with the portal). */
export const MANUAL_METHODS = ["cash", "bank_transfer", "manual"] as const;

export const paymentSchema = z.object({
  orderId: z.uuid(),
  amount: positiveMoney,
  method: z.enum(MANUAL_METHODS),
  purpose: z.enum(E.payment_purpose),
  reference: optionalText(120),
  paidAt: optionalDate,
  notes: optionalText(1000),
  confirmNow: z.boolean(),
  /** Generated once per form render; a resubmission reuses it and is rejected by the DB as a duplicate. */
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/),
});
export type PaymentInput = z.input<typeof paymentSchema>;
export type PaymentOutput = z.output<typeof paymentSchema>;

export const paymentTransitionSchema = z.object({
  paymentId: z.uuid(),
  to: z.enum(["confirmed", "failed", "cancelled", "refunded"]),
});

// ----------------------------------------------------------------- expenses
export const EXPENSE_CATEGORIES = [
  "rent",
  "utilities",
  "supplies",
  "software",
  "marketing",
  "printing",
  "transport",
  "taxes",
  "other",
] as const;

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(2, "required").max(500, "tooLong"),
  amount: positiveMoney,
  expenseDate: isoDate,
  paidTo: optionalText(200),
  paymentMethod: z.union([z.enum(E.payment_method), z.literal("")]).transform((v) => v || null),
});
export type ExpenseInput = z.input<typeof expenseSchema>;
export type ExpenseOutput = z.output<typeof expenseSchema>;

export const salaryRunSchema = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/, "required") });

// ----------------------------------------------------------------- documents
export const documentMetaSchema = z.object({
  title: z.string().trim().min(1, "required").max(300, "tooLong"),
  category: z.enum(E.document_category),
  visibility: z.enum(E.document_visibility),
  description: optionalText(2000),
  tags: z
    .string()
    .max(500, "tooLong")
    .transform((v) =>
      [
        ...new Set(
          v
            .split(/[,،]/)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean),
        ),
      ]
        .slice(0, 20)
        .map((s) => s.slice(0, 40)),
    ),
  orderId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  customerId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
});
export type DocumentMetaInput = z.input<typeof documentMetaSchema>;

// ----------------------------------------------------------------- calendar
export const calendarEventSchema = z
  .object({
    title: z.string().trim().min(2, "required").max(300, "tooLong"),
    type: z.enum(E.calendar_event_type),
    startsAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "required"),
    endsAt: z
      .string()
      .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "required")
      .transform((v) => v || null),
    allDay: z.boolean(),
    description: optionalText(2000),
    orderId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
    assignedTo: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  })
  .refine((v) => !v.endsAt || Date.parse(v.endsAt) >= Date.parse(v.startsAt), { path: ["endsAt"], message: "number" });
export type CalendarEventInput = z.input<typeof calendarEventSchema>;
export type CalendarEventOutput = z.output<typeof calendarEventSchema>;

// ----------------------------------------------------------------- reports
export function reportRange(sp: { from?: string; to?: string }, today: string) {
  const valid = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const to = valid(sp.to) ?? today;
  const from = valid(sp.from) ?? `${today.slice(0, 7)}-01`;
  return from <= to ? { from, to } : { from: to, to: from };
}
