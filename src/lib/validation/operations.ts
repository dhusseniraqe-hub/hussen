import { z } from "zod";
import { Constants } from "@/types/database";

/*
 * Phase 2 schemas. Forms submit strings; these schemas normalise them into DB-ready
 * values (null for empty optionals, numbers for money). Messages are t.validation keys.
 */

const E = Constants.public.Enums;

const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min >= 3 ? "nameMin" : "required")
    .max(max, "tooLong");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => v || null);

const phone = z
  .string()
  .trim()
  .max(20, "tooLong")
  .refine((v) => v === "" || /^\+?[0-9 ]{7,20}$/.test(v), "phone")
  .transform((v) => v || null);

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "tooLong")
  .refine((v) => v === "" || z.email().safeParse(v).success, "email")
  .transform((v) => v || null);

// disabled selects submit undefined
const optionalUuid = z
  .preprocess((v) => v ?? "", z.union([z.uuid(), z.literal("")]))
  .transform((v) => v || null);

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.union([z.enum(values), z.literal("")]).transform((v) => (v || null) as T[number] | null);

const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "required")
  .transform((v) => v || null);

const money = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, "") || 0)))
  .refine((v) => Number.isFinite(v) && v >= 0 && v <= 999_999_999_999, "number");

const optionalInt = (min: number, max: number) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => (v === "" || v === null ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), "number");

// ----------------------------------------------------------------- customers
export const customerSchema = z.object({
  fullName: text(200, 3),
  phone,
  whatsapp: phone,
  email: optionalEmail,
  universityId: optionalUuid,
  departmentId: optionalUuid,
  specialization: optionalText(200),
  academicLevel: optionalEnum(E.academic_level),
  studyYear: optionalInt(1, 10),
  city: optionalText(100),
  source: z.enum(["office", "portal", "whatsapp", "referral", "social", "import", "other"]),
  internalNotes: optionalText(10000),
});
export type CustomerInput = z.input<typeof customerSchema>;
export type CustomerOutput = z.output<typeof customerSchema>;

export const linkCustomerSchema = z.object({
  customerId: z.uuid(),
  email: z.string().trim().toLowerCase().pipe(z.email("email")),
});

// ----------------------------------------------------------------- services
export const serviceSchema = z.object({
  nameAr: text(200, 2),
  nameEn: optionalText(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,80}$/, "required"),
  category: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,40}$/, "required"),
  descriptionAr: optionalText(4000),
  descriptionEn: optionalText(4000),
  pricingUnit: z.enum(["fixed", "per_page", "per_word", "per_hour"]),
  basePrice: money,
  estimatedDays: optionalInt(0, 365),
  isPublic: z.boolean(),
  isActive: z.boolean(),
  sortOrder: optionalInt(0, 10000).transform((v) => v ?? 0),
});
export type ServiceInput = z.input<typeof serviceSchema>;
export type ServiceOutput = z.output<typeof serviceSchema>;

export const servicePriceSchema = z
  .object({
    serviceId: z.uuid(),
    academicLevel: optionalEnum(E.academic_level),
    unitPrice: money,
    minPrice: money,
    urgentMultiplier: z
      .union([z.string(), z.number()])
      .transform((v) => Number(v))
      .refine((v) => Number.isFinite(v) && v >= 1 && v <= 10, "number"),
    validFrom: optionalDate,
    validTo: optionalDate,
  })
  .refine((v) => !v.validFrom || !v.validTo || v.validTo >= v.validFrom, { path: ["validTo"], message: "number" });
export type ServicePriceInput = z.input<typeof servicePriceSchema>;
export type ServicePriceOutput = z.output<typeof servicePriceSchema>;

export const quoteSchema = z.object({
  serviceId: z.uuid(),
  academicLevel: optionalEnum(E.academic_level),
  units: z
    .union([z.string(), z.number()])
    .transform((v) => (v === "" ? 1 : Number(v)))
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 1_000_000, "number"),
  urgent: z.boolean(),
});

// ----------------------------------------------------------------- orders
export const orderSchema = z
  .object({
    customerId: z.uuid("required"),
    serviceId: optionalUuid,
    title: text(300, 3),
    details: optionalText(20000),
    academicLevel: optionalEnum(E.academic_level),
    pages: optionalInt(0, 100000),
    language: optionalEnum(["ar", "en", "ku", "other"] as const),
    orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "required"),
    dueDate: optionalDate,
    assignedTo: optionalUuid,
    priority: z.enum(E.order_priority),
    price: money,
    discount: money,
    depositRequired: money,
  })
  .refine((v) => !v.dueDate || v.dueDate >= v.orderDate, { path: ["dueDate"], message: "number" })
  .refine((v) => v.discount <= v.price, { path: ["discount"], message: "number" })
  .refine((v) => v.depositRequired <= v.price - v.discount, { path: ["depositRequired"], message: "number" });
export type OrderInput = z.input<typeof orderSchema>;
export type OrderOutput = z.output<typeof orderSchema>;

export const orderStatusSchema = z
  .object({
    orderId: z.uuid(),
    status: z.enum(E.order_status),
    note: optionalText(1000),
    cancelReason: optionalText(1000),
  })
  .refine((v) => v.status !== "cancelled" || Boolean(v.cancelReason), { path: ["cancelReason"], message: "required" });

export const orderProgressSchema = z.object({
  orderId: z.uuid(),
  progress: z.number().int().min(0).max(100),
});

export const orderAssignSchema = z.object({ orderId: z.uuid(), assignedTo: optionalUuid });

export const orderItemSchema = z.object({
  orderId: z.uuid(),
  description: text(500, 1),
  quantity: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => Number.isFinite(v) && v > 0 && v <= 100000, "number"),
  unitPrice: money,
});
export type OrderItemInput = z.input<typeof orderItemSchema>;
export type OrderItemOutput = z.output<typeof orderItemSchema>;

// ----------------------------------------------------------------- employees
export const employeeSchema = z.object({
  fullName: text(200, 3),
  jobTitle: optionalText(120),
  phone,
  email: optionalEmail,
  hireDate: optionalDate,
  baseSalary: z
    .union([z.string(), z.number()])
    .transform((v) => (v === "" ? null : Number(String(v).replace(/[,\s]/g, ""))))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "number"),
  profileId: optionalUuid,
  isActive: z.boolean(),
  notes: optionalText(4000),
});
export type EmployeeInput = z.input<typeof employeeSchema>;
export type EmployeeOutput = z.output<typeof employeeSchema>;

// ----------------------------------------------------------------- tasks
export const taskSchema = z.object({
  title: text(300, 3),
  description: optionalText(4000),
  assignedTo: optionalUuid,
  orderId: optionalUuid,
  dueAt: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "required")
    .transform((v) => (v ? new Date(v).toISOString() : null)),
  priority: z.enum(E.order_priority),
});
export type TaskInput = z.input<typeof taskSchema>;
export type TaskOutput = z.output<typeof taskSchema>;

export const taskStatusSchema = z.object({ taskId: z.uuid(), status: z.enum(E.task_status) });
export const taskRatingSchema = z.object({ taskId: z.uuid(), rating: z.number().int().min(1).max(5) });

/** Bounded, sanitised list parameters from the URL. */
export function listParams(sp: Record<string, string | string[] | undefined>) {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.slice(0, 100) ?? "";
  };
  return {
    q: one("q").trim(),
    page: Math.max(1, Math.min(10_000, Number.parseInt(one("page") || "1", 10) || 1)),
    one,
  };
}
