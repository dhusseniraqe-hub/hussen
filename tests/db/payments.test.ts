import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

const insertPayment = `
  insert into public.payments (order_id, customer_id, amount, method, purpose, idempotency_key, status)
  values ($1, $2, $3, 'cash', 'deposit', $4, $5) returning id`;

describe("payments ledger", () => {
  it("confirmed payments update the order paid/remaining amounts", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 300000 });
      await db.act(user(acc));
      const { id } = await db.one<{ id: string }>(insertPayment, [order, cust, 100000, "pay-key-0001", "pending"]);
      let o = await db.one<{ amount_paid: string; remaining: string }>(
        "select amount_paid, remaining from public.orders where id = $1",
        [order],
      );
      expect([o.amount_paid, o.remaining]).toEqual(["0.00", "300000.00"]);

      await db.q("update public.payments set status = 'confirmed' where id = $1", [id]);
      o = await db.one("select amount_paid, remaining from public.orders where id = $1", [order]);
      expect([o.amount_paid, o.remaining]).toEqual(["100000.00", "200000.00"]);

      const p = await db.one<{ confirmed_by: string }>("select confirmed_by from public.payments where id = $1", [id]);
      expect(p.confirmed_by).toBe(acc);
    }));

  it("rejects duplicate idempotency keys (double submission)", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.act(user(acc));
      await db.q(insertPayment, [order, cust, 1000, "dup-key-0001", "pending"]);
      expect((await db.tryQ(insertPayment, [order, cust, 1000, "dup-key-0001", "pending"]))?.code).toBe("23505");
    }));

  it("rejects the same gateway reference twice (double webhook)", () =>
    withTx(async (db) => {
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.act({ kind: "service_role" });
      const sql = `insert into public.payments (order_id, customer_id, amount, method, idempotency_key, provider, provider_reference)
                   values ($1, $2, 1000, 'zaincash', $3, 'zaincash', 'TX-42')`;
      await db.q(sql, [order, cust, "wh-key-0001"]);
      expect((await db.tryQ(sql, [order, cust, "wh-key-0002"]))?.code).toBe("23505");
    }));

  it("rejects over-payment beyond the order total", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 50000 });
      await db.act(user(acc));
      await db.q(insertPayment, [order, cust, 40000, "over-key-0001", "confirmed"]);
      expect((await db.tryQ(insertPayment, [order, cust, 20000, "over-key-0002", "confirmed"]))?.code).toBe("23514");
    }));

  it("payments are immutable and cannot be deleted", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("super_admin");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.act(user(acc));
      const { id } = await db.one<{ id: string }>(insertPayment, [order, cust, 1000, "imm-key-0001", "confirmed"]);
      expect((await db.tryQ("update public.payments set amount = 1 where id = $1", [id]))?.code).toBe("42501");
      expect((await db.tryQ("update public.payments set status = 'pending' where id = $1", [id]))?.code).toBe("23514");
      await db.act({ kind: "superuser" });
      expect((await db.tryQ("delete from public.payments where id = $1", [id]))?.code).toBe("42501");
    }));

  it("a refund reverses the paid amount", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 100000 });
      await db.act(user(acc));
      const { id } = await db.one<{ id: string }>(insertPayment, [order, cust, 60000, "ref-key-0001", "confirmed"]);
      await db.q("update public.payments set status = 'refunded' where id = $1", [id]);
      const o = await db.one<{ amount_paid: string }>("select amount_paid from public.orders where id = $1", [order]);
      expect(o.amount_paid).toBe("0.00");
    }));

  it("amount_paid cannot be edited by hand", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("super_admin");
      const order = await db.createOrder(await db.createCustomer());
      await db.act(user(mgr));
      expect((await db.tryQ("update public.orders set amount_paid = 999 where id = $1", [order]))?.code).toBe("42501");
    }));

  it("invoice status follows payments", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 100000 });
      await db.act(user(acc));
      const { id: inv } = await db.one<{ id: string }>(
        "insert into public.invoices (customer_id, order_id, subtotal, status) values ($1, $2, 100000, 'issued') returning id",
        [cust, order],
      );
      const pay = `insert into public.payments (invoice_id, customer_id, amount, method, idempotency_key, status)
                   values ($1, $2, $3, 'bank_transfer', $4, 'confirmed')`;
      await db.q(pay, [inv, cust, 40000, "inv-key-0001"]);
      expect((await db.one<{ status: string }>("select status from public.invoices where id = $1", [inv])).status).toBe(
        "partially_paid",
      );
      await db.q(pay, [inv, cust, 60000, "inv-key-0002"]);
      const i = await db.one<{ status: string; balance: string }>(
        "select status, balance from public.invoices where id = $1",
        [inv],
      );
      expect(i).toEqual({ status: "paid", balance: "0.00" });
      // order_id was inherited from the invoice
      const o = await db.one<{ amount_paid: string }>("select amount_paid from public.orders where id = $1", [order]);
      expect(o.amount_paid).toBe("100000.00");
    }));
});
