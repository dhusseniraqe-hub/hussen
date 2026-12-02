import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

describe("signup trigger", () => {
  it("creates a profile with the student role by default", () =>
    withTx(async (db) => {
      const id = await db.createUser({ meta: { full_name: "Ali" } });
      const p = await db.one<{ account_type: string; full_name: string }>(
        "select account_type, full_name from public.profiles where id = $1",
        [id],
      );
      expect(p).toEqual({ account_type: "student", full_name: "Ali" });
      const roles = await db.q<{ code: string }>(
        "select r.code from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = $1",
        [id],
      );
      expect(roles.map((r) => r.code)).toEqual(["student"]);
    }));

  it("never grants staff roles from user-controlled metadata", () =>
    withTx(async (db) => {
      const id = await db.createUser({ meta: { account_type: "super_admin", role: "super_admin" } });
      await db.act(user(id));
      const { my_roles } = await db.one<{ my_roles: string[] }>("select public.my_roles()");
      expect(my_roles).toEqual(["student"]);
    }));

  it("allows self-selecting researcher", () =>
    withTx(async (db) => {
      const id = await db.createUser({ meta: { account_type: "researcher" } });
      await db.act(user(id));
      const { my_roles } = await db.one<{ my_roles: string[] }>("select public.my_roles()");
      expect(my_roles).toEqual(["researcher"]);
    }));
});

describe("student data isolation (IDOR)", () => {
  it("a student sees only their own orders, never another student's", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const b = await db.createUser();
      const orderA = await db.createOrder(await db.createCustomer(a, "Student A"));
      const orderB = await db.createOrder(await db.createCustomer(b, "Student B"));

      await db.act(user(a));
      const visible = await db.q<{ id: string }>("select id from public.orders");
      expect(visible.map((o) => o.id)).toEqual([orderA]);

      // direct ID lookup of someone else's order returns nothing
      expect(await db.q("select id from public.orders where id = $1", [orderB])).toHaveLength(0);
      // status history follows the same rule
      expect(await db.q("select 1 from public.order_status_history where order_id = $1", [orderB])).toHaveLength(0);
      expect(await db.q("select 1 from public.order_status_history where order_id = $1", [orderA])).toHaveLength(1);
    }));

  it("students cannot read the customers table (internal notes stay private)", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      await db.createCustomer(a);
      await db.act(user(a));
      expect(await db.q("select * from public.customers")).toHaveLength(0);
    }));

  it("students cannot create orders, customers or payments directly", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const cust = await db.createCustomer(a);
      const order = await db.createOrder(cust);
      await db.act(user(a));
      expect((await db.tryQ("insert into public.customers (full_name) values ('x y')"))?.code).toBe("42501");
      expect((await db.tryQ("insert into public.orders (customer_id, title) values ($1, 'hack')", [cust]))?.code).toBe(
        "42501",
      );
      expect(
        (
          await db.tryQ(
            `insert into public.payments (order_id, customer_id, amount, method, idempotency_key, status)
             values ($1, $2, 100, 'manual', 'student-fake-0001', 'confirmed')`,
            [order, cust],
          )
        )?.code,
      ).toBe("42501");
    }));

  it("students see their invoices/payments but not other students'", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const b = await db.createUser();
      const custA = await db.createCustomer(a);
      const custB = await db.createCustomer(b);
      const ordA = await db.createOrder(custA);
      const ordB = await db.createOrder(custB);
      for (const [c, o, k] of [
        [custA, ordA, "a"],
        [custB, ordB, "b"],
      ]) {
        await db.q(
          `insert into public.invoices (customer_id, order_id, subtotal, status) values ($1, $2, 100000, 'issued')`,
          [c, o],
        );
        await db.q(
          `insert into public.payments (order_id, customer_id, amount, method, idempotency_key, status)
           values ($1, $2, 1000, 'cash', $3, 'confirmed')`,
          [o, c, `seed-payment-${k}`],
        );
      }
      await db.act(user(a));
      const invoices = await db.q<{ customer_id: string }>("select customer_id from public.invoices");
      expect(invoices.map((i) => i.customer_id)).toEqual([custA]);
      const payments = await db.q<{ order_id: string }>("select order_id from public.payments");
      expect(payments.map((p) => p.order_id)).toEqual([ordA]);
    }));

  it("students cannot escalate privileged profile fields", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      await db.act(user(a));
      expect(await db.tryQ("update public.profiles set full_name = 'New Name' where id = $1", [a])).toBeNull();
      expect((await db.tryQ("update public.profiles set account_type = 'staff' where id = $1", [a]))?.code).toBe(
        "42501",
      );
      expect((await db.tryQ("update public.profiles set is_active = false where id = $1", [a]))?.code).toBe("42501");
      // cannot write user_roles at all
      expect(
        (
          await db.tryQ(
            "insert into public.user_roles (user_id, role_id, office_id) select $1, 1, office_id from public.profiles where id = $1",
            [a],
          )
        )?.code,
      ).toBe("42501");
    }));

  it("internal chat notes are hidden from the student", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const staff = await db.createStaff("office_manager");
      const order = await db.createOrder(await db.createCustomer(a));
      await db.act(user(staff));
      await db.q("insert into public.messages (order_id, body) values ($1, 'hello student')", [order]);
      await db.q("insert into public.messages (order_id, body, is_internal) values ($1, 'staff only', true)", [order]);
      await db.act(user(a));
      const msgs = await db.q<{ body: string }>("select body from public.messages order by created_at");
      expect(msgs.map((m) => m.body)).toEqual(["hello student"]);
      expect(
        (await db.tryQ("insert into public.messages (order_id, body, is_internal) values ($1, 'x', true)", [order]))
          ?.code,
      ).toBe("42501");
    }));

  it("global_search returns nothing sensitive to students", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      await db.createCustomer(null, "Zainab Searchable");
      await db.act(user(a));
      expect(await db.q("select * from public.global_search('Zainab')")).toHaveLength(0);
    }));
});

describe("anonymous access", () => {
  it("anon can read the public service catalog and plans only", () =>
    withTx(async (db) => {
      await db.createCustomer(null, "Hidden Person");
      await db.act({ kind: "anon" });
      expect((await db.q("select id from public.services")).length).toBeGreaterThan(0);
      expect((await db.q("select id from public.subscription_plans")).length).toBe(3);
      expect((await db.tryQ("select * from public.customers"))?.code).toBe("42501");
      expect((await db.tryQ("select * from public.orders"))?.code).toBe("42501");
      const settings = await db.q<{ key: string }>("select key from public.settings");
      expect(settings.every((s) => s.key.startsWith("office."))).toBe(true);
    }));
});

describe("storage policies", () => {
  it("portal users write only to their own folder", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const b = await db.createUser();
      await db.act(user(a));
      const { office } = await db.one<{ office: string }>("select private.current_office_id()::text as office");
      expect(
        await db.tryQ("insert into storage.objects (bucket_id, name) values ('documents', $1)", [
          `${office}/portal/${a}/doc/v1-file.pdf`,
        ]),
      ).toBeNull();
      expect(
        (
          await db.tryQ("insert into storage.objects (bucket_id, name) values ('documents', $1)", [
            `${office}/portal/${b}/doc/v1-file.pdf`,
          ])
        )?.code,
      ).toBe("42501");
      expect(
        (
          await db.tryQ("insert into storage.objects (bucket_id, name) values ('documents', $1)", [
            `${office}/office/doc/v1-file.pdf`,
          ])
        )?.code,
      ).toBe("42501");
    }));
});
