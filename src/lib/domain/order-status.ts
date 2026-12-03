import type { Enums } from "@/types/database";

export type OrderStatus = Enums<"order_status">;

export const ORDER_STATUSES: readonly OrderStatus[] = [
  "new",
  "quotation",
  "awaiting_payment",
  "in_progress",
  "under_review",
  "revision",
  "ready_for_delivery",
  "completed",
  "cancelled",
];

/** Mirrors public.order_status_transition_allowed() — the DB is authoritative; tests keep them in sync. */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  new: ["quotation", "awaiting_payment", "in_progress", "cancelled"],
  quotation: ["new", "awaiting_payment", "cancelled"],
  awaiting_payment: ["quotation", "in_progress", "cancelled"],
  in_progress: ["under_review", "ready_for_delivery", "cancelled"],
  under_review: ["in_progress", "revision", "ready_for_delivery"],
  revision: ["in_progress", "under_review"],
  ready_for_delivery: ["revision", "completed"],
  completed: ["revision"],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return from === to || ORDER_TRANSITIONS[from].includes(to);
}

export const isTerminal = (s: OrderStatus) => s === "cancelled";
