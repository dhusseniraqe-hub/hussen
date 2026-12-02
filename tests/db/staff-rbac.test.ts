import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

describe("role-based access for staff", () => {
  it("employee sees only orders assigned to them", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const cust = await db.createCustomer();
      const mine = await db.createOrder(cust, { assignedTo: emp });
      await db.createOrder(cust);
      await db.act(user(emp));
      const rows = await db.q<{ id: string }>("select id from public.orders");
      expect(rows.map((r) => r.id)).toEqual([mine]);
    }));

  it("employee may move status on an assigned order but not change price or reassign", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const other = await db.createStaff("employee");
      const order = await db.createOrder(await db.createCustomer(), { assignedTo: emp });
      await db.act(user(emp));
      expect(
        await db.tryQ("update public.orders set status = 'in_progress', progress = 20 where id = $1", [order]),
      ).toBeNull();
      expect((await db.tryQ("update public.orders set price = 1 where id = $1", [order]))?.code).toBe("42501");
      expect((await db.tryQ("update public.orders set assigned_to = $2 where id = $1", [order, other]))?.code).toBe(
        "42501",
      );
    }));

  it("employee cannot read finance data", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { assignedTo: emp });
      await db.q(
        `insert into public.payments (order_id, customer_id, amount, method, idempotency_key, status)
         values ($1, $2, 5000, 'cash', 'emp-test-0001', 'confirmed')`,
        [order, cust],
      );
      await db.q(`insert into public.expenses (category, description, amount) values ('rent', 'Office rent', 500000)`);
      await db.act(user(emp));
      expect(await db.q("select * from public.payments")).toHaveLength(0);
      expect(await db.q("select * from public.expenses")).toHaveLength(0);
      expect(await db.q("select * from public.audit_logs")).toHaveLength(0);
    }));

  it("accountant reads finance but cannot manage users", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const target = await db.createUser();
      await db.q(`insert into public.expenses (category, description, amount) values ('rent', 'Office rent', 500000)`);
      await db.act(user(acc));
      expect(await db.q("select * from public.expenses")).toHaveLength(1);
      expect((await db.tryQ("select public.assign_role($1, 'employee')", [target]))?.code).toBe("42501");
    }));

  it("order status machine rejects invalid transitions and records history", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const order = await db.createOrder(await db.createCustomer());
      await db.act(user(mgr));
      expect((await db.tryQ("update public.orders set status = 'completed' where id = $1", [order]))?.code).toBe(
        "23514",
      );
      expect((await db.tryQ("update public.orders set status = 'cancelled' where id = $1", [order]))?.code).toBe(
        "23514",
      ); // reason required
      await db.q("update public.orders set status = 'in_progress' where id = $1", [order]);
      await db.q("update public.orders set status = 'ready_for_delivery' where id = $1", [order]);
      await db.q("update public.orders set status = 'completed' where id = $1", [order]);
      const o = await db.one<{ progress: number; delivered_at: Date | null }>(
        "select progress, delivered_at from public.orders where id = $1",
        [order],
      );
      expect(o.progress).toBe(100);
      expect(o.delivered_at).not.toBeNull();
      const hist = await db.q<{ to_status: string; changed_by: string | null }>(
        "select to_status, changed_by from public.order_status_history where order_id = $1 order by id",
        [order],
      );
      expect(hist.map((h) => h.to_status)).toEqual(["new", "in_progress", "ready_for_delivery", "completed"]);
      expect(hist.slice(1).every((h) => h.changed_by === mgr)).toBe(true);
    }));

  it("generates sequential human-readable order numbers", () =>
    withTx(async (db) => {
      const cust = await db.createCustomer();
      const o1 = await db.createOrder(cust);
      const o2 = await db.createOrder(cust);
      const rows = await db.q<{ order_number: string }>(
        "select order_number from public.orders where id in ($1, $2) order by order_number",
        [o1, o2],
      );
      const year = new Intl.DateTimeFormat("en", { timeZone: "Asia/Baghdad", year: "numeric" }).format(new Date());
      expect(rows[0].order_number).toMatch(new RegExp(`^ORD-${year}-\\d{6}$`));
      const n = rows.map((r) => Number(r.order_number.slice(-6)));
      expect(n[1] - n[0]).toBe(1);
    }));
});

describe("admin MFA enforced in the database", () => {
  it("staff permissions require aal2 when the office policy demands MFA", () =>
    withTx(async (db) => {
      await db.setMfaRequired(true);
      const mgr = await db.createStaff("office_manager");
      await db.createCustomer();
      await db.act(user(mgr, "aal1"));
      expect(await db.q("select * from public.customers")).toHaveLength(0);
      const { my_permissions } = await db.one<{ my_permissions: string[] }>("select public.my_permissions()");
      expect(my_permissions).toEqual([]);
      await db.act(user(mgr, "aal2"));
      expect((await db.q("select * from public.customers")).length).toBeGreaterThan(0);
    }));

  it("portal permissions do not require MFA", () =>
    withTx(async (db) => {
      await db.setMfaRequired(true);
      const s = await db.createUser();
      await db.act(user(s, "aal1"));
      const { my_permissions } = await db.one<{ my_permissions: string[] }>("select public.my_permissions()");
      expect(my_permissions).toEqual(["ai.use", "portal.access", "research.use"]);
    }));
});

describe("role management (privilege escalation)", () => {
  it("office manager can grant lower roles but not super_admin or office_manager", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const target = await db.createUser();
      await db.act(user(mgr));
      expect(await db.tryQ("select public.assign_role($1, 'employee')", [target])).toBeNull();
      expect((await db.tryQ("select public.assign_role($1, 'super_admin')", [target]))?.code).toBe("42501");
      expect((await db.tryQ("select public.assign_role($1, 'office_manager')", [target]))?.code).toBe("42501");
      const p = await db.one<{ account_type: string }>("select account_type from public.profiles where id = $1", [
        target,
      ]);
      expect(p.account_type).toBe("staff");
    }));

  it("students cannot call role RPCs", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      expect((await db.tryQ("select public.assign_role($1, 'super_admin')", [s]))?.code).toBe("42501");
      expect((await db.tryQ("select public.set_user_active($1, true)", [s]))?.code).toBe("42501");
    }));

  it("the last super admin cannot be removed", () =>
    withTx(async (db) => {
      await db.q(
        "delete from public.user_roles where role_id = (select id from public.roles where code = 'super_admin')",
      );
      const sa = await db.createStaff("super_admin");
      await db.act(user(sa));
      expect((await db.tryQ("select public.revoke_role($1, 'super_admin')", [sa]))?.code).toBe("42501");
    }));

  it("deactivated staff lose all permissions immediately", () =>
    withTx(async (db) => {
      const sa = await db.createStaff("super_admin");
      const emp = await db.createStaff("accountant");
      await db.act(user(sa));
      await db.q("select public.set_user_active($1, false)", [emp]);
      await db.act(user(emp));
      const { my_permissions } = await db.one<{ my_permissions: string[] }>("select public.my_permissions()");
      expect(my_permissions).toEqual([]);
    }));
});

describe("audit log", () => {
  it("records changes with the acting user and is append-only", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("super_admin");
      const cust = await db.createCustomer();
      await db.act(user(mgr));
      await db.q("update public.customers set city = 'Baghdad' where id = $1", [cust]);
      const log = await db.one<{ actor_id: string; changed_fields: string[] }>(
        "select actor_id, changed_fields from public.audit_logs where table_name = 'customers' and record_id = $1 and action = 'UPDATE'",
        [cust],
      );
      expect(log.actor_id).toBe(mgr);
      expect(log.changed_fields).toEqual(["city"]);
      expect((await db.tryQ("delete from public.audit_logs"))?.code).toBe("42501");
      expect((await db.tryQ("update public.audit_logs set action = 'CUSTOM'"))?.code).toBe("42501");
      await db.act({ kind: "superuser" });
      expect((await db.tryQ("update public.audit_logs set action = 'CUSTOM'"))?.code).toBe("42501");
    }));
});
