import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { dueState, todayInBaghdad } from "@/lib/i18n/dates";
import { phaseForHref, visibleNav } from "@/lib/navigation/admin-nav";
import {
  customerSchema,
  employeeSchema,
  listParams,
  orderSchema,
  orderStatusSchema,
  serviceSchema,
  servicePriceSchema,
  taskSchema,
} from "@/lib/validation/operations";

const uuid = "3f1e2c1a-1234-4abc-9def-0123456789ab";

describe("customer schema", () => {
  const base = {
    fullName: "Zainab Ali",
    phone: "",
    whatsapp: "",
    email: "",
    universityId: "",
    departmentId: "",
    specialization: "",
    academicLevel: "",
    studyYear: "",
    city: "",
    source: "office",
    internalNotes: "",
  };
  it("normalises empty optionals to null", () => {
    const v = customerSchema.parse(base);
    expect(v).toMatchObject({ phone: null, email: null, universityId: null, academicLevel: null, studyYear: null });
    // a disabled <select> (department before a university is chosen) submits undefined
    expect(customerSchema.parse({ ...base, departmentId: undefined }).departmentId).toBeNull();
  });
  it("validates phone, email, study year", () => {
    expect(customerSchema.safeParse({ ...base, phone: "12ab" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...base, email: "not-mail" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...base, studyYear: "11" }).success).toBe(false);
    expect(customerSchema.parse({ ...base, email: " A@B.IQ ", studyYear: "2" })).toMatchObject({
      email: "a@b.iq",
      studyYear: 2,
    });
  });
  it("rejects names that are too short", () => {
    expect(customerSchema.safeParse({ ...base, fullName: "A" }).success).toBe(false);
  });
});

describe("order schema", () => {
  const base = {
    customerId: uuid,
    serviceId: "",
    title: "Chapter two",
    details: "",
    academicLevel: "master",
    pages: "40",
    language: "ar",
    orderDate: "2026-12-01",
    dueDate: "2026-12-20",
    assignedTo: "",
    priority: "normal",
    price: "300,000",
    discount: "0",
    depositRequired: "150000",
  };
  it("parses money strings and numbers", () => {
    const v = orderSchema.parse(base);
    expect(v).toMatchObject({ price: 300000, depositRequired: 150000, pages: 40, serviceId: null });
  });
  it("enforces discount ≤ price and deposit ≤ total", () => {
    expect(orderSchema.safeParse({ ...base, discount: "400000" }).success).toBe(false);
    expect(orderSchema.safeParse({ ...base, discount: "100000", depositRequired: "250000" }).success).toBe(false);
  });
  it("due date cannot precede order date", () => {
    expect(orderSchema.safeParse({ ...base, dueDate: "2026-11-01" }).success).toBe(false);
  });
  it("requires a customer", () => {
    expect(orderSchema.safeParse({ ...base, customerId: "" }).success).toBe(false);
  });
  it("cancellation requires a reason", () => {
    expect(
      orderStatusSchema.safeParse({ orderId: uuid, status: "cancelled", note: "", cancelReason: "" }).success,
    ).toBe(false);
    expect(
      orderStatusSchema.safeParse({ orderId: uuid, status: "cancelled", note: "", cancelReason: "student request" })
        .success,
    ).toBe(true);
  });
});

describe("service & pricing schemas", () => {
  it("slug must be url-safe", () => {
    const base = {
      nameAr: "تدقيق",
      nameEn: "",
      slug: "proofreading",
      category: "language",
      descriptionAr: "",
      descriptionEn: "",
      pricingUnit: "per_page",
      basePrice: "2000",
      estimatedDays: "3",
      isPublic: true,
      isActive: true,
      sortOrder: "",
    };
    expect(serviceSchema.parse(base).sortOrder).toBe(0);
    expect(serviceSchema.safeParse({ ...base, slug: "تدقيق لغوي" }).success).toBe(false);
  });
  it("price rule validity window and multiplier bounds", () => {
    const base = {
      serviceId: uuid,
      academicLevel: "",
      unitPrice: "1000",
      minPrice: "0",
      urgentMultiplier: "1.5",
      validFrom: "",
      validTo: "",
    };
    expect(servicePriceSchema.safeParse(base).success).toBe(true);
    expect(servicePriceSchema.safeParse({ ...base, urgentMultiplier: "0.5" }).success).toBe(false);
    expect(servicePriceSchema.safeParse({ ...base, validFrom: "2026-12-10", validTo: "2026-12-01" }).success).toBe(
      false,
    );
  });
});

describe("employee & task schemas", () => {
  it("salary optional but non-negative", () => {
    const base = {
      fullName: "Ahmed Kareem",
      jobTitle: "",
      phone: "",
      email: "",
      hireDate: "",
      baseSalary: "",
      profileId: "",
      isActive: true,
      notes: "",
    };
    expect(employeeSchema.parse(base).baseSalary).toBeNull();
    expect(employeeSchema.safeParse({ ...base, baseSalary: "-5" }).success).toBe(false);
  });
  it("task due date becomes ISO", () => {
    const v = taskSchema.parse({
      title: "Review",
      description: "",
      assignedTo: "",
      orderId: "",
      dueAt: "2026-12-05T10:00",
      priority: "high",
    });
    expect(v.dueAt).toMatch(/^2026-12-05T\d{2}:00:00\.000Z$/);
  });
});

describe("due state (Asia/Baghdad)", () => {
  it("classifies due dates", () => {
    const today = "2026-12-02";
    expect(dueState("2026-12-01", "in_progress", today)).toBe("overdue");
    expect(dueState("2026-12-02", "new", today)).toBe("today");
    expect(dueState("2026-12-03", "new", today)).toBe("upcoming");
    expect(dueState("2026-12-01", "completed", today)).toBe("none");
    expect(dueState(null, "new", today)).toBe("none");
  });
  it("uses Baghdad's calendar day", () => {
    expect(todayInBaghdad(new Date("2026-12-01T22:30:00Z"))).toBe("2026-12-02");
  });
});

describe("list params & navigation", () => {
  it("bounds page and trims query", () => {
    expect(listParams({ q: "  ali ", page: "-3" })).toMatchObject({ q: "ali", page: 1 });
    expect(listParams({ page: "abc" }).page).toBe(1);
  });
  it("implemented modules are not phase-gated", () => {
    expect(phaseForHref("/admin/customers/123")).toBeUndefined();
    expect(phaseForHref("/admin/orders")).toBeUndefined();
    expect(phaseForHref("/admin/invoices")).toBeUndefined();
    expect(phaseForHref("/admin/documents/x")).toBeUndefined();
    expect(phaseForHref("/admin/library/x")).toBeUndefined(); // enabled in Phase 5
  });
  it("employees see customers, orders, services and tasks but not employees", () => {
    const keys = visibleNav(ROLE_PERMISSIONS.employee).flatMap((g) => g.items.map((i) => i.key));
    expect(keys).toEqual(expect.arrayContaining(["customers", "orders", "services", "tasks"]));
    expect(keys).not.toContain("employees");
  });
});
