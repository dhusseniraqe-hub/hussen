import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

describe("customers", () => {
  it("staff with customers.write can create; employees cannot", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const emp = await db.createStaff("employee");
      await db.act(user(mgr));
      const { customer_number } = await db.one<{ customer_number: string }>(
        "insert into public.customers (full_name, phone) values ('Zahraa Ali', '+964 770 000 0000') returning customer_number",
      );
      expect(customer_number).toMatch(/^CUS-\d{4}-\d{6}$/);
      await db.act(user(emp));
      expect((await db.tryQ("insert into public.customers (full_name) values ('Nope Person')"))?.code).toBe("42501");
      expect((await db.q("select id from public.customers")).length).toBe(1); // employees can read
    }));

  it("archiving requires customers.archive", () =>
    withTx(async (db) => {
      const spec = await db.createStaff("academic_specialist"); // read only
      const mgr = await db.createStaff("office_manager");
      const cust = await db.createCustomer();
      await db.act(user(spec));
      // specialist has no customers.write → update matches 0 rows under RLS
      await db.q("update public.customers set archived_at = now() where id = $1", [cust]);
      await db.act(user(mgr));
      const row = await db.one<{ archived_at: string | null }>(
        "select archived_at from public.customers where id = $1",
        [cust],
      );
      expect(row.archived_at).toBeNull();
      await db.q("update public.customers set archived_at = now() where id = $1", [cust]);
      expect(
        (
          await db.one<{ a: boolean }>("select archived_at is not null as a from public.customers where id = $1", [
            cust,
          ])
        ).a,
      ).toBe(true);
    }));

  it("customer number and office are immutable", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("super_admin");
      const cust = await db.createCustomer();
      await db.act(user(mgr));
      expect((await db.tryQ("update public.customers set customer_number = 'X' where id = $1", [cust]))?.code).toBe(
        "42501",
      );
    }));

  it("only portal accounts can be linked to a customer", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const student = await db.createUser();
      const staff = await db.createStaff("employee");
      const cust = await db.createCustomer();
      await db.act(user(mgr));
      expect(await db.tryQ("update public.customers set profile_id = $2 where id = $1", [cust, student])).toBeNull();
      const other = await db.createCustomer();
      expect((await db.tryQ("update public.customers set profile_id = $2 where id = $1", [other, staff]))?.code).toBe(
        "23514",
      );
      // the same student can't be linked twice
      expect((await db.tryQ("update public.customers set profile_id = $2 where id = $1", [other, student]))?.code).toBe(
        "23505",
      );
    }));
});

describe("orders", () => {
  it("assignee must be active staff", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const student = await db.createUser();
      const emp = await db.createStaff("employee");
      const cust = await db.createCustomer();
      await db.act(user(mgr));
      expect(
        (
          await db.tryQ("insert into public.orders (customer_id, title, assigned_to) values ($1, 'Bad assignee', $2)", [
            cust,
            student,
          ])
        )?.code,
      ).toBe("23514");
      expect(
        await db.tryQ("insert into public.orders (customer_id, title, assigned_to) values ($1, 'Good assignee', $2)", [
          cust,
          emp,
        ]),
      ).toBeNull();
    }));

  it("change_order_status records the note and respects the state machine", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const order = await db.createOrder(await db.createCustomer(), { assignedTo: emp });
      await db.act(user(emp));
      await db.q("select public.change_order_status($1, 'in_progress', 'بدأت العمل')", [order]);
      const h = await db.one<{ note: string; changed_by: string }>(
        "select note, changed_by from public.order_status_history where order_id = $1 and to_status = 'in_progress'",
        [order],
      );
      expect(h).toEqual({ note: "بدأت العمل", changed_by: emp });
      expect((await db.tryQ("select public.change_order_status($1, 'completed')", [order]))?.code).toBe("23514");
    }));

  it("employees cannot change the status of orders not assigned to them", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const order = await db.createOrder(await db.createCustomer());
      await db.act(user(emp));
      expect((await db.tryQ("select public.change_order_status($1, 'in_progress')", [order]))?.code).toBe("P0002");
    }));

  it("cancellation stores the reason in history", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const order = await db.createOrder(await db.createCustomer());
      await db.act(user(mgr));
      expect((await db.tryQ("select public.change_order_status($1, 'cancelled')", [order]))?.code).toBe("23514");
      await db.q("select public.change_order_status($1, 'cancelled', null, 'العميل ألغى الطلب')", [order]);
      const h = await db.one<{ note: string }>(
        "select note from public.order_status_history where order_id = $1 and to_status = 'cancelled'",
        [order],
      );
      expect(h.note).toBe("العميل ألغى الطلب");
    }));

  it("sync_order_price_from_items sums the lines server-side", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const order = await db.createOrder(await db.createCustomer(), { price: 0 });
      await db.act(user(mgr));
      await db.q(
        "insert into public.order_items (order_id, description, quantity, unit_price) values ($1, 'Chapter 1', 2, 25000), ($1, 'Formatting', 1, 15000)",
        [order],
      );
      const { sync_order_price_from_items } = await db.one<{ sync_order_price_from_items: string }>(
        "select public.sync_order_price_from_items($1)",
        [order],
      );
      expect(sync_order_price_from_items).toBe("65000.00");
      const o = await db.one<{ price: string; remaining: string }>(
        "select price, remaining from public.orders where id = $1",
        [order],
      );
      expect(o).toEqual({ price: "65000.00", remaining: "65000.00" });
    }));

  it("employees cannot edit order items", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const order = await db.createOrder(await db.createCustomer(), { assignedTo: emp });
      await db.act(user(emp));
      expect(
        (await db.tryQ("insert into public.order_items (order_id, description) values ($1, 'x')", [order]))?.code,
      ).toBe("42501");
    }));
});

describe("pricing", () => {
  it("quote uses the most specific rule, minimum price and urgency", () =>
    withTx(async (db) => {
      const svc = await db.one<{ id: string }>(
        "insert into public.services (slug, name_ar, pricing_unit, base_price) values ('t-per-page', 'خدمة اختبار', 'per_page', 1000) returning id",
      );
      await db.q(
        `insert into public.service_prices (service_id, academic_level, unit_price, min_price, urgent_multiplier)
         values ($1, null, 2000, 10000, 1.5), ($1, 'master', 3000, 20000, 2)`,
        [svc.id],
      );
      await db.act({ kind: "anon" });
      const q = async (level: string | null, units: number, urgent: boolean) =>
        (
          await db.one<{ total: string }>("select total from public.quote_service_price($1, $2, $3, $4)", [
            svc.id,
            level,
            units,
            urgent,
          ])
        ).total;
      expect(await q("bachelor", 10, false)).toBe("20000"); // generic rule 2000×10
      expect(await q("bachelor", 2, false)).toBe("10000"); // min price
      expect(await q("master", 10, false)).toBe("30000"); // exact-level rule
      expect(await q("master", 10, true)).toBe("60000"); // urgent ×2
    }));

  it("fixed-price services ignore units and fall back to base price", () =>
    withTx(async (db) => {
      const svc = await db.one<{ id: string }>(
        "insert into public.services (slug, name_ar, pricing_unit, base_price) values ('t-fixed', 'ثابت', 'fixed', 75000) returning id",
      );
      const r = await db.one<{ total: string; units: string }>(
        "select total, units from public.quote_service_price($1, null, 40, false)",
        [svc.id],
      );
      expect(r).toEqual({ total: "75000", units: "1" });
    }));
});

describe("tasks", () => {
  it("assignees can move status but not reassign; managers can rate", () =>
    withTx(async (db) => {
      const spec = await db.createStaff("academic_specialist");
      const emp = await db.createStaff("employee");
      await db.act(user(spec));
      const { id } = await db.one<{ id: string }>(
        "insert into public.tasks (title, assigned_to) values ('Review chapter 2', $1) returning id",
        [emp],
      );
      await db.act(user(emp));
      expect((await db.q("select id from public.tasks")).map((t) => t.id)).toEqual([id]);
      expect(await db.tryQ("update public.tasks set status = 'done' where id = $1", [id])).toBeNull();
      expect((await db.tryQ("update public.tasks set assigned_to = null where id = $1", [id]))?.code).toBe("42501");
      await db.act(user(spec));
      await db.q("update public.tasks set rating = 5 where id = $1", [id]);
      const t = await db.one<{ completed_at: string | null; rating: number }>(
        "select completed_at, rating from public.tasks where id = $1",
        [id],
      );
      expect(t.completed_at).not.toBeNull();
      expect(t.rating).toBe(5);
    }));

  it("employees cannot create tasks", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      await db.act(user(emp));
      expect((await db.tryQ("insert into public.tasks (title) values ('self task')"))?.code).toBe("42501");
    }));
});

describe("staff workload", () => {
  it("reports open, overdue and completed orders per assignee", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const emp = await db.createStaff("employee");
      const cust = await db.createCustomer();
      await db.createOrder(cust, { assignedTo: emp });
      const late = await db.createOrder(cust, { assignedTo: emp });
      await db.q("update public.orders set order_date = current_date - 10, due_date = current_date - 1 where id = $1", [
        late,
      ]);
      await db.act(user(mgr));
      const row = await db.one<{ open_orders: string; overdue_orders: string }>(
        "select open_orders, overdue_orders from public.staff_workload(30) where profile_id = $1",
        [emp],
      );
      expect(row).toEqual({ open_orders: "2", overdue_orders: "1" });
      const staff = await db.q<{ id: string }>("select id from public.assignable_staff()");
      expect(staff.map((s) => s.id)).toEqual(expect.arrayContaining([mgr, emp]));
    }));

  it("assignable_staff is empty for students", () =>
    withTx(async (db) => {
      await db.createStaff("employee");
      const s = await db.createUser();
      await db.act(user(s));
      expect(await db.q("select * from public.assignable_staff()")).toHaveLength(0);
    }));
});
