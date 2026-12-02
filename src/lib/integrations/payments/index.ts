import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Enums } from "@/types/database";

/**
 * Payment provider abstraction (spec §10).
 *
 * Phase 3 ships the offline providers used by staff (cash, bank transfer, manual).
 * Online gateways (ZainCash, Qi Card, Vee Pay) are added in Phase 4 as adapters that
 * implement this interface in "test" mode until the owner supplies production keys.
 *
 * Rules every adapter must follow:
 *   - never treat a browser redirect as proof of payment;
 *   - verify webhook signatures with verifyHmacSignature() (constant-time);
 *   - confirm status by calling the provider API server-side (fetchStatus);
 *   - record each webhook once in payment_webhook_events (unique provider+event_id).
 */
export type ProviderId = Enums<"payment_method">;
export type ProviderMode = "offline" | "test" | "live";

export type CheckoutRequest = {
  paymentId: string;
  amount: number;
  currency: "IQD";
  description: string;
  returnUrl: string;
};
export type CheckoutResult = { redirectUrl: string; providerReference: string };
export type VerifiedEvent = { eventId: string; providerReference: string; status: "confirmed" | "failed" | "pending" };

export interface PaymentProvider {
  readonly id: ProviderId;
  readonly mode: ProviderMode;
  /** Offline providers return null: staff record and confirm the payment manually. */
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult | null>;
  verifyWebhook(rawBody: string, headers: Headers): Promise<VerifiedEvent | null>;
  fetchStatus(providerReference: string): Promise<"confirmed" | "failed" | "pending">;
}

function offline(id: ProviderId): PaymentProvider {
  return {
    id,
    mode: "offline",
    async createCheckout() {
      return null;
    },
    async verifyWebhook() {
      return null; // offline methods never accept webhooks
    },
    async fetchStatus() {
      return "pending"; // requires a human confirmation with payments.confirm
    },
  };
}

const registry = new Map<ProviderId, PaymentProvider>([
  ["cash", offline("cash")],
  ["bank_transfer", offline("bank_transfer")],
  ["manual", offline("manual")],
]);

export function getPaymentProvider(id: ProviderId): PaymentProvider | null {
  return registry.get(id) ?? null;
}

export function registerPaymentProvider(p: PaymentProvider) {
  registry.set(p.id, p);
}

/** Constant-time HMAC-SHA256 verification of a webhook body (hex or base64 signature). */
export function verifyHmacSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const mac = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const candidates = [Buffer.from(signature.replace(/^sha256=/, ""), "hex"), Buffer.from(signature, "base64")];
  return candidates.some((c) => c.length === mac.length && timingSafeEqual(c, mac));
}
