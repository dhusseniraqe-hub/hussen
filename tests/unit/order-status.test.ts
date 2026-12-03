import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canTransition, ORDER_STATUSES, ORDER_TRANSITIONS } from "@/lib/domain/order-status";
import { Constants } from "@/types/database";

const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20261202000400_orders_workflow.sql"), "utf8");

describe("order status machine", () => {
  it("covers every DB enum value", () => {
    expect([...ORDER_STATUSES].sort()).toEqual([...Constants.public.Enums.order_status].sort());
  });

  it("TS transitions equal the SQL transition list", () => {
    const fnBody = sql.slice(
      sql.indexOf("order_status_transition_allowed"),
      sql.indexOf("$$;", sql.indexOf("order_status_transition_allowed")),
    );
    const pairs = [...fnBody.matchAll(/\('([a-z_]+)',\s*'([a-z_]+)'\)/g)].map((m) => `${m[1]}>${m[2]}`).sort();
    const ts = Object.entries(ORDER_TRANSITIONS)
      .flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`))
      .sort();
    expect(ts).toEqual(pairs);
  });

  it("enforces the business rules", () => {
    expect(canTransition("new", "completed")).toBe(false);
    expect(canTransition("ready_for_delivery", "completed")).toBe(true);
    expect(canTransition("completed", "revision")).toBe(true);
    expect(ORDER_TRANSITIONS.cancelled).toEqual([]);
    expect(canTransition("in_progress", "in_progress")).toBe(true);
  });
});
