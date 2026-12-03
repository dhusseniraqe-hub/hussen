import { z } from "zod";
import type { Permission } from "@/lib/auth/permissions";
import ar from "@/lib/i18n/dictionaries/ar";
import en from "@/lib/i18n/dictionaries/en";
import { customerSchema, orderSchema } from "@/lib/validation/operations";
import { Constants, type Enums, type TablesInsert } from "@/types/database";

/*
 * Import definitions: canonical columns (with Arabic/English header aliases), row
 * mapping + validation, and duplicate keys. Pure functions (no I/O) so they are unit-tested.
 */

export type ImportEntity = "customers" | "orders" | "sources";
export const IMPORT_ENTITIES: readonly ImportEntity[] = ["customers", "orders", "sources"];

export type Column = { key: string; required?: boolean; aliases: string[] };

export type LookupContext = {
  today: string;
  universities: Map<string, string>; // normalized name → id
  services: Map<string, string>; // slug / normalized name → id
  customers: Map<string, string>; // customer_number / phone digits → id
  existingKeys: Set<string>; // duplicate keys already in the database
};

export type RowResult<T> = { ok: true; value: T; dupKey: string | null } | { ok: false; issues: string[] };

export type EntityDef<T> = {
  permission: Permission;
  columns: Column[];
  map: (row: Record<string, string>, ctx: LookupContext) => RowResult<T>;
};

export const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const phoneKey = (s: string) => {
  const d = s.replace(/\D/g, "");
  return d.length >= 7 ? `tel:${d.slice(-10)}` : "";
};

function enumFrom<T extends string>(
  values: readonly T[],
  labels: Record<string, string>[],
  raw: string,
): T | "" | null {
  if (!raw) return "";
  const r = norm(raw);
  for (const v of values) {
    if (norm(v) === r) return v;
    if (labels.some((l) => l[v] && norm(l[v]!) === r)) return v;
  }
  return null; // unknown value
}

function issuesFrom(error: z.ZodError, fieldMap: Record<string, string>): string[] {
  return error.issues.map((i) => `${fieldMap[String(i.path[0])] ?? String(i.path[0])}:${i.message}`);
}

// ---------------------------------------------------------------- customers
const customerColumns: Column[] = [
  { key: "full_name", required: true, aliases: ["name", "الاسم", "الاسم_الكامل", "اسم_العميل"] },
  { key: "phone", aliases: ["mobile", "الهاتف", "رقم_الهاتف", "الموبايل"] },
  { key: "whatsapp", aliases: ["واتساب"] },
  { key: "email", aliases: ["البريد", "البريد_الإلكتروني", "الايميل"] },
  { key: "university", aliases: ["الجامعة"] },
  { key: "specialization", aliases: ["التخصص"] },
  { key: "academic_level", aliases: ["level", "المرحلة", "المرحلة_الدراسية"] },
  { key: "study_year", aliases: ["year", "السنة", "السنة_الدراسية"] },
  { key: "city", aliases: ["المدينة"] },
  { key: "notes", aliases: ["ملاحظات", "internal_notes"] },
];

const customers: EntityDef<TablesInsert<"customers">> = {
  permission: "customers.write",
  columns: customerColumns,
  map(row, ctx) {
    const issues: string[] = [];
    const level = enumFrom(
      Constants.public.Enums.academic_level,
      [ar.academicLevels, en.academicLevels],
      row.academic_level ?? "",
    );
    if (level === null) issues.push("academic_level:required");
    const universityId = row.university ? ctx.universities.get(norm(row.university)) : undefined;
    if (row.university && !universityId) issues.push("university:required");
    const parsed = customerSchema.safeParse({
      fullName: row.full_name ?? "",
      phone: row.phone ?? "",
      whatsapp: row.whatsapp ?? "",
      email: row.email ?? "",
      universityId: universityId ?? "",
      departmentId: "",
      specialization: row.specialization ?? "",
      academicLevel: level ?? "",
      studyYear: row.study_year ?? "",
      city: row.city ?? "",
      source: "import",
      internalNotes: row.notes ?? "",
    });
    if (!parsed.success) issues.push(...issuesFrom(parsed.error, { fullName: "full_name", studyYear: "study_year" }));
    if (issues.length || !parsed.success) return { ok: false, issues };
    const v = parsed.data;
    const dupKey = (v.phone && phoneKey(v.phone)) || (v.email ? `mail:${v.email}` : null);
    return {
      ok: true,
      dupKey,
      value: {
        full_name: v.fullName,
        phone: v.phone,
        whatsapp: v.whatsapp,
        email: v.email,
        university_id: v.universityId,
        specialization: v.specialization,
        academic_level: v.academicLevel,
        study_year: v.studyYear,
        city: v.city,
        source: "import",
        internal_notes: v.internalNotes,
      },
    };
  },
};

// ---------------------------------------------------------------- orders
const orders: EntityDef<TablesInsert<"orders">> = {
  permission: "orders.write",
  columns: [
    {
      key: "customer",
      required: true,
      aliases: ["customer_number", "customer_phone", "العميل", "رقم_العميل", "هاتف_العميل"],
    },
    { key: "title", required: true, aliases: ["العنوان", "عنوان_العمل"] },
    { key: "service", aliases: ["الخدمة", "نوع_الخدمة"] },
    { key: "details", aliases: ["التفاصيل"] },
    { key: "academic_level", aliases: ["المرحلة", "المرحلة_الدراسية"] },
    { key: "pages", aliases: ["الصفحات", "عدد_الصفحات"] },
    { key: "order_date", aliases: ["date", "تاريخ_الطلب"] },
    { key: "due_date", aliases: ["deadline", "موعد_التسليم"] },
    { key: "priority", aliases: ["الأولوية"] },
    { key: "price", aliases: ["السعر"] },
    { key: "discount", aliases: ["الخصم"] },
    { key: "deposit", aliases: ["العربون"] },
  ],
  map(row, ctx) {
    const issues: string[] = [];
    const ref = (row.customer ?? "").trim();
    const customerId =
      ctx.customers.get(ref.toUpperCase()) ?? (phoneKey(ref) ? ctx.customers.get(phoneKey(ref)) : undefined);
    if (!customerId) issues.push("customer:customerNotFound");
    const serviceId = row.service
      ? (ctx.services.get(row.service.trim().toLowerCase()) ?? ctx.services.get(norm(row.service)))
      : undefined;
    if (row.service && !serviceId) issues.push("service:required");
    const level = enumFrom(
      Constants.public.Enums.academic_level,
      [ar.academicLevels, en.academicLevels],
      row.academic_level ?? "",
    );
    if (level === null) issues.push("academic_level:required");
    const priority = enumFrom(
      Constants.public.Enums.order_priority,
      [ar.orders.priorities, en.orders.priorities],
      row.priority ?? "",
    );
    if (priority === null) issues.push("priority:required");
    const parsed = orderSchema.safeParse({
      customerId: customerId ?? "",
      serviceId: serviceId ?? "",
      title: row.title ?? "",
      details: row.details ?? "",
      academicLevel: level ?? "",
      pages: row.pages ?? "",
      language: "",
      orderDate: row.order_date || ctx.today,
      dueDate: row.due_date ?? "",
      assignedTo: "",
      priority: (priority || "normal") as Enums<"order_priority">,
      price: row.price || "0",
      discount: row.discount || "0",
      depositRequired: row.deposit || "0",
    });
    if (!parsed.success)
      issues.push(
        ...issuesFrom(parsed.error, {
          depositRequired: "deposit",
          orderDate: "order_date",
          dueDate: "due_date",
          customerId: "customer",
        }).filter((i) => !i.startsWith("customer:") || !issues.includes("customer:customerNotFound")),
      );
    if (issues.length || !parsed.success) return { ok: false, issues };
    const v = parsed.data;
    return {
      ok: true,
      dupKey: `order:${v.customerId}|${norm(v.title)}|${v.orderDate}`,
      value: {
        customer_id: v.customerId,
        service_id: v.serviceId,
        title: v.title,
        details: v.details,
        academic_level: v.academicLevel,
        pages: v.pages,
        order_date: v.orderDate,
        due_date: v.dueDate,
        priority: v.priority,
        price: v.price,
        discount: v.discount,
        deposit_required: v.depositRequired,
        source: "import",
      },
    };
  },
};

// ---------------------------------------------------------------- research sources
export function normalizeDoi(raw: string): string | null {
  const d = raw
    .trim()
    .replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "")
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}

export function parseAuthors(raw: string): { family: string; given: string }[] {
  return raw
    .split(";")
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((a) => {
      const [family, given] = a.includes(",")
        ? a.split(",", 2).map((s) => s.trim())
        : [a.split(" ").slice(-1)[0] ?? a, a.split(" ").slice(0, -1).join(" ")];
      return { family: (family ?? "").slice(0, 120), given: (given ?? "").slice(0, 120) };
    });
}

const sourceSchema = z.object({
  title: z.string().trim().min(2, "required").max(1000, "tooLong"),
  year: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1500 && Number(v) <= 2100), "number")
    .transform((v) => (v ? Number(v) : null)),
  url: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "required")
    .transform((v) => v || null),
});

const sources: EntityDef<TablesInsert<"research_sources">> = {
  permission: "library.manage",
  columns: [
    { key: "title", required: true, aliases: ["العنوان"] },
    { key: "authors", aliases: ["author", "المؤلفون", "المؤلف"] },
    { key: "year", aliases: ["سنة_النشر", "السنة"] },
    { key: "journal", aliases: ["المجلة"] },
    { key: "publisher", aliases: ["الناشر"] },
    { key: "doi", aliases: [] },
    { key: "url", aliases: ["الرابط"] },
    { key: "abstract", aliases: ["الملخص"] },
    { key: "keywords", aliases: ["الكلمات_المفتاحية"] },
    { key: "specialization", aliases: ["التخصص"] },
    { key: "source_type", aliases: ["type", "النوع"] },
    { key: "visibility", aliases: ["الظهور"] },
  ],
  map(row) {
    const issues: string[] = [];
    const doi = row.doi ? normalizeDoi(row.doi) : null;
    if (row.doi && !doi) issues.push("doi:required");
    const type = enumFrom(Constants.public.Enums.source_type, [], row.source_type ?? "");
    if (type === null) issues.push("source_type:required");
    const visibility = enumFrom(Constants.public.Enums.source_visibility, [], row.visibility ?? "");
    if (visibility === null) issues.push("visibility:required");
    const parsed = sourceSchema.safeParse({ title: row.title ?? "", year: row.year ?? "", url: row.url ?? "" });
    if (!parsed.success) issues.push(...issuesFrom(parsed.error, {}));
    if (issues.length || !parsed.success) return { ok: false, issues };
    const v = parsed.data;
    const list = (s?: string) =>
      (s ?? "")
        .split(/[;,،]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 30);
    return {
      ok: true,
      dupKey: doi ? `doi:${doi}` : `src:${norm(v.title)}|${v.year ?? ""}`,
      value: {
        title: v.title,
        authors: parseAuthors(row.authors ?? ""),
        year: v.year,
        journal: row.journal || null,
        publisher: row.publisher || null,
        doi,
        url: v.url,
        abstract: row.abstract || null,
        keywords: list(row.keywords),
        specialization: row.specialization || null,
        source_type: (type || "article") as Enums<"source_type">,
        visibility: (visibility || "internal") as Enums<"source_visibility">,
      },
    };
  },
};

export const ENTITY_DEFS = { customers, orders, sources } as const;

/** Map file headers to canonical keys. Returns unknown and missing-required headers. */
export function resolveHeaders(headers: string[], columns: Column[]) {
  const lookup = new Map<string, string>();
  for (const c of columns) {
    lookup.set(c.key, c.key);
    for (const a of c.aliases) lookup.set(a.toLowerCase(), c.key);
  }
  const mapping = headers.map((h) => lookup.get(h) ?? null);
  const unknown = headers.filter((_, i) => !mapping[i] && headers[i]);
  const present = new Set(mapping.filter(Boolean));
  const missing = columns.filter((c) => c.required && !present.has(c.key)).map((c) => c.key);
  return { mapping, unknown, missing };
}

export type PreviewRow = {
  index: number;
  state: "valid" | "invalid" | "duplicate";
  issues: string[];
  cells: Record<string, string>;
};

/** Validate + dedupe all rows (in file and against existing DB keys). */
export function evaluateRows<T>(
  def: EntityDef<T>,
  rows: Record<string, string>[],
  mapping: (string | null)[],
  headers: string[],
  ctx: LookupContext,
) {
  const seen = new Set<string>();
  const valid: T[] = [];
  const preview: PreviewRow[] = rows.map((raw, i) => {
    const row: Record<string, string> = {};
    headers.forEach((h, j) => {
      const k = mapping[j];
      if (k) row[k] = raw[h] ?? "";
    });
    const res = def.map(row, ctx);
    if (!res.ok) return { index: i + 2, state: "invalid", issues: res.issues, cells: row };
    if (res.dupKey && ctx.existingKeys.has(res.dupKey))
      return { index: i + 2, state: "duplicate", issues: ["dupInDb"], cells: row };
    if (res.dupKey && seen.has(res.dupKey))
      return { index: i + 2, state: "duplicate", issues: ["dupInFile"], cells: row };
    if (res.dupKey) seen.add(res.dupKey);
    valid.push(res.value);
    return { index: i + 2, state: "valid", issues: [], cells: row };
  });
  return { preview, valid };
}
