import { z } from "zod";
import { Constants } from "@/types/database";

const E = Constants.public.Enums;

/** Disabled/empty inputs arrive as undefined or null; treat them as "". */
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => v ?? "", schema);

export const serviceRequestSchema = z.object({
  serviceId: z.uuid("required"),
  title: z.string().trim().min(3, "nameMin").max(300, "tooLong"),
  details: z.string().trim().min(10, "required").max(20000, "tooLong"),
  academicLevel: blank(z.union([z.enum(E.academic_level), z.literal("")])).transform((v) => v || null),
  pages: blank(z.union([z.string(), z.number()]))
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 100000), "number"),
  language: blank(z.union([z.enum(["ar", "en", "ku", "other"]), z.literal("")])).transform((v) => v || null),
  dueDate: blank(
    z
      .string()
      .trim()
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "required"),
  ).transform((v) => v || null),
  urgent: z.boolean(),
});
export type ServiceRequestInput = z.input<typeof serviceRequestSchema>;
export type ServiceRequestOutput = z.output<typeof serviceRequestSchema>;

export const quotationResponseSchema = z.object({
  quotationId: z.uuid(),
  accept: z.boolean(),
  note: z.string().trim().max(1000, "tooLong").optional().default(""),
});

export const revisionSchema = z.object({
  orderId: z.uuid(),
  note: z.string().trim().min(5, "required").max(1000, "tooLong"),
});

export const PORTAL_PAY_METHODS = ["bank_transfer", "zaincash", "qi_card", "vee_pay"] as const;

export const receiptPaymentSchema = z.object({
  orderId: z.uuid(),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => Number(String(v).replace(/[,\s]/g, "")))
    .refine((v) => Number.isFinite(v) && v > 0, "number"),
  method: z.enum(PORTAL_PAY_METHODS),
  reference: z.string().trim().min(3, "required").max(120, "tooLong"),
  documentId: z.uuid("required"),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/),
});

export const messageSchema = z.object({
  orderId: z.uuid(),
  body: z.string().trim().min(1, "required").max(5000, "tooLong"),
  internal: z.boolean().optional().default(false),
});

export const quotationSchema = z
  .object({
    orderId: z.uuid(),
    amount: z
      .union([z.string(), z.number()])
      .transform((v) => Number(String(v).replace(/[,\s]/g, "")))
      .refine((v) => Number.isFinite(v) && v >= 0, "number"),
    depositAmount: z
      .union([z.string(), z.number()])
      .transform((v) => Number(String(v).replace(/[,\s]/g, "") || 0))
      .refine((v) => Number.isFinite(v) && v >= 0, "number"),
    validUntil: z
      .string()
      .trim()
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "required")
      .transform((v) => v || null),
    notes: z
      .string()
      .trim()
      .max(2000, "tooLong")
      .transform((v) => v || null),
  })
  .refine((v) => v.depositAmount <= v.amount, { path: ["depositAmount"], message: "number" });
export type QuotationInput = z.input<typeof quotationSchema>;
export type QuotationOutput = z.output<typeof quotationSchema>;
