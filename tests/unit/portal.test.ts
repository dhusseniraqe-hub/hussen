import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "@/lib/i18n/dictionaries/ar";
import en from "@/lib/i18n/dictionaries/en";
import { notificationText } from "@/lib/i18n/notification-text";
import { verifyHmacSignature } from "@/lib/integrations/payments";
import { sandboxGatewayEnabled, signSandboxEvent } from "@/lib/integrations/payments/sandbox";
import {
  messageSchema,
  quotationSchema,
  receiptPaymentSchema,
  revisionSchema,
  serviceRequestSchema,
} from "@/lib/validation/portal";

const uuid = "3f1e2c1a-1234-4abc-9def-0123456789ab";

describe("portal schemas", () => {
  it("service request normalises optionals and requires real details", () => {
    const base = {
      serviceId: uuid,
      title: "Survey analysis",
      details: "Master thesis survey data, 200 responses",
      academicLevel: "",
      pages: "",
      language: "",
      dueDate: "",
      urgent: false,
    };
    expect(serviceRequestSchema.parse(base)).toMatchObject({
      academicLevel: null,
      pages: null,
      language: null,
      dueDate: null,
    });
    expect(serviceRequestSchema.safeParse({ ...base, details: "short" }).success).toBe(false);
    expect(serviceRequestSchema.safeParse({ ...base, pages: "0" }).success).toBe(false);
    // regression (found by the full-stack E2E): disabled inputs send undefined, empty dates null
    expect(serviceRequestSchema.parse({ ...base, pages: undefined, dueDate: null, academicLevel: null })).toMatchObject(
      {
        pages: null,
        dueDate: null,
        academicLevel: null,
      },
    );
  });
  it("receipt payments need a receipt document and strong idempotency key", () => {
    const base = {
      orderId: uuid,
      amount: "50,000",
      method: "bank_transfer",
      reference: "TRX-1",
      documentId: uuid,
      idempotencyKey: crypto.randomUUID(),
    };
    expect(receiptPaymentSchema.parse(base).amount).toBe(50000);
    expect(receiptPaymentSchema.safeParse({ ...base, method: "cash" }).success).toBe(false); // cash is office-only
    expect(receiptPaymentSchema.safeParse({ ...base, documentId: "" }).success).toBe(false);
    expect(receiptPaymentSchema.safeParse({ ...base, idempotencyKey: "short" }).success).toBe(false);
  });
  it("quotation deposit cannot exceed amount; revision needs a description; chat bounds", () => {
    expect(
      quotationSchema.safeParse({ orderId: uuid, amount: "100", depositAmount: "200", validUntil: "", notes: "" })
        .success,
    ).toBe(false);
    expect(revisionSchema.safeParse({ orderId: uuid, note: "fix" }).success).toBe(false);
    expect(messageSchema.safeParse({ orderId: uuid, body: "   " }).success).toBe(false);
    expect(messageSchema.safeParse({ orderId: uuid, body: "x".repeat(5001) }).success).toBe(false);
  });
});

describe("notification rendering", () => {
  it("renders in the reader's language with translated status", () => {
    expect(notificationText(ar, "order.status", { order_number: "ORD-2026-000001", status: "in_progress" }, "x")).toBe(
      "تحديث حالة الطلب ORD-2026-000001: قيد التنفيذ",
    );
    expect(notificationText(en, "quotation.sent", { order_number: "ORD-1" }, "x")).toBe(
      "You received a quotation for ORD-1",
    );
    expect(notificationText(en, "unknown.type", {}, "fallback")).toBe("fallback");
  });
  it("every notification type emitted by the database has a translation", () => {
    for (const type of [
      "order.submitted",
      "order.status",
      "quotation.sent",
      "quotation.accepted",
      "quotation.rejected",
      "message.new",
      "payment.submitted",
      "payment.confirmed",
      "payment.failed",
      "payment.refunded",
    ]) {
      expect(ar.notifications.types).toHaveProperty([type]);
      expect(en.notifications.types).toHaveProperty([type]);
    }
  });
});

describe("sandbox gateway safety", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is disabled unless explicitly configured, and never in production", () => {
    vi.stubEnv("PAYMENTS_MODE", "");
    expect(sandboxGatewayEnabled()).toBe(false);
    vi.stubEnv("PAYMENTS_MODE", "test");
    vi.stubEnv("PAYMENTS_SANDBOX_SECRET", "s");
    vi.stubEnv("NODE_ENV", "development");
    expect(sandboxGatewayEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(sandboxGatewayEnabled()).toBe(false);
  });

  it("signs events that only the shared secret verifies", () => {
    vi.stubEnv("PAYMENTS_SANDBOX_SECRET", "sandbox-secret");
    const { body, signature } = signSandboxEvent("SBX-x", "confirmed");
    expect(JSON.parse(body)).toMatchObject({ reference: "SBX-x", status: "confirmed", livemode: false });
    expect(verifyHmacSignature(body, signature, "sandbox-secret")).toBe(true);
    expect(verifyHmacSignature(body, signature, "other")).toBe(false);
    const forged = createHmac("sha256", "attacker").update(body).digest("hex");
    expect(verifyHmacSignature(body, forged, "sandbox-secret")).toBe(false);
  });
});
