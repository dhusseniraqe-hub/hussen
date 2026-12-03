import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

describe("performance guards", () => {
  it("every foreign key in public has a supporting index (Supabase linter: unindexed_foreign_keys)", () =>
    withTx(async (db) => {
      await db.act({ kind: "superuser" });
      const missing = await db.q<{ tbl: string; col: string }>(`
        select c.conrelid::regclass::text as tbl, a.attname as col
          from pg_constraint c
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
         where c.contype = 'f' and c.connamespace = 'public'::regnamespace
           and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
         order by 1, 2`);
      expect(missing).toEqual([]);
    }));

  it("every public table has RLS enabled", () =>
    withTx(async (db) => {
      await db.act({ kind: "superuser" });
      const open = await db.q<{ relname: string }>(`
        select relname from pg_class
         where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
         order by 1`);
      expect(open).toEqual([]);
    }));

  it("RLS policies call auth/permission helpers through (select …) so they run once per query", () =>
    withTx(async (db) => {
      await db.act({ kind: "superuser" });
      // Supabase linter: auth_rls_initplan — bare auth.uid()/has_permission() re-evaluate per row.
      const bare = await db.q<{ tablename: string; policyname: string }>(`
        with p as (
          select tablename, policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as expr
            from pg_policies where schemaname = 'public'
        ), n as (
          select tablename, policyname,
                 (length(expr) - length(replace(expr, 'auth.uid(', ''))) / length('auth.uid(')
               + (length(expr) - length(replace(expr, 'private.has_permission(', ''))) / length('private.has_permission(')
                 as total,
                 (length(expr) - length(replace(expr, 'SELECT auth.uid(', ''))) / length('SELECT auth.uid(')
               + (length(expr) - length(replace(expr, 'SELECT private.has_permission(', ''))) / length('SELECT private.has_permission(')
                 as wrapped
            from p
        )
        select tablename, policyname from n where total > wrapped order by 1, 2`);
      expect(bare).toEqual([]);
    }));
});

describe("scheduled maintenance", () => {
  it("expire_quotations expires only sent quotations past their validity; students cannot run it", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      await db.q(
        "select public.portal_submit_request((select id from public.services where is_active limit 1), 'Cron test', 'Details long enough for the request.')",
      );
      const mgr = await db.createStaff("office_manager");
      await db.act(user(mgr, "aal2"));
      const { id: order } = await db.one<{ id: string }>("select id from public.orders where title = 'Cron test'");
      const ins = `insert into public.quotations (order_id, amount, deposit_amount, valid_until, status)
                   values ($1, 1000, 0, $2, 'draft') returning id`;
      const old = (await db.one<{ id: string }>(ins, [order, "2020-01-01"])).id;
      await db.q("select public.send_quotation($1)", [old]);
      await db.act(user(s));
      expect((await db.tryQ("select public.expire_quotations()"))?.code).toBe("42501");
      await db.act({ kind: "service_role" });
      expect((await db.one<{ n: number }>("select public.expire_quotations() as n")).n).toBe(1);
      const q = await db.one<{ status: string }>("select status from public.quotations where id = $1", [old]);
      expect(q.status).toBe("expired");
      expect((await db.one<{ n: number }>("select public.expire_quotations() as n")).n).toBe(0);
    }));
});

describe("shared rate-limit store", () => {
  it("counts atomically per key, resets after the window, and is service-role only", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      expect((await db.tryQ("select * from public.rate_limit_hit('login:1.2.3.4:x', 60000)"))?.code).toBe("42501");
      await db.act({ kind: "anon" });
      expect((await db.tryQ("select * from public.rate_limit_hit('login:1.2.3.4:x', 60000)"))?.code).toBe("42501");
      await db.act({ kind: "service_role" });
      const hit = () => db.one<{ count: number }>("select count from public.rate_limit_hit('k1', 60000)");
      expect((await hit()).count).toBe(1);
      expect((await hit()).count).toBe(2);
      expect((await db.one<{ count: number }>("select count from public.rate_limit_hit('k2', 60000)")).count).toBe(1);
      await db.act({ kind: "superuser" });
      await db.q("update private.rate_limits set reset_at = now() - interval '1 second' where key = 'k1'");
      await db.act({ kind: "service_role" });
      expect((await hit()).count).toBe(1); // new window
      await db.act({ kind: "superuser" });
      await db.q("update private.rate_limits set reset_at = now() - interval '1 second' where key = 'k2'");
      await db.act({ kind: "service_role" });
      expect((await db.one<{ n: number }>("select public.purge_rate_limits() as n")).n).toBe(1);
    }));
});

describe("personal data export helper", () => {
  it("my_customer_records returns only the caller's own record, without staff notes", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const b = await db.createUser();
      await db.act({ kind: "superuser" });
      const office = (await db.one<{ id: string }>("select office_id as id from public.profiles where id = $1", [a]))
        .id;
      await db.q(
        "insert into public.customers (office_id, profile_id, full_name, internal_notes) values ($1, $2, 'Alpha', 'secret'), ($1, $3, 'Bravo', null)",
        [office, a, b],
      );
      await db.act(user(a));
      const rows = await db.q<{ full_name: string }>("select * from public.my_customer_records()");
      expect(rows.map((r) => r.full_name)).toEqual(["Alpha"]);
      expect(Object.keys(rows[0]!)).not.toContain("internal_notes");
      await db.act({ kind: "anon" });
      expect((await db.tryQ("select * from public.my_customer_records()"))?.code).toBe("42501");
    }));
});

describe("account erasure", () => {
  it("deleting a user keeps their payments (ledger) but clears the link; the ledger stays immutable otherwise", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const student = await db.createUser();
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.act(user(acc));
      const { id } = await db.one<{ id: string }>(
        `insert into public.payments (order_id, customer_id, payer_profile_id, amount, method, purpose, idempotency_key, status)
         values ($1, $2, $3, 5000, 'cash', 'deposit', 'erase-key-0001', 'confirmed') returning id`,
        [order, cust, student],
      );
      // while the profile exists, nobody (not even the service role) may rewrite the payer
      await db.act({ kind: "service_role" });
      expect((await db.tryQ("update public.payments set payer_profile_id = null where id = $1", [id]))?.code).toBe(
        "42501",
      );

      await db.act({ kind: "superuser" });
      await db.q("delete from auth.users where id = $1", [student]);
      const p = await db.one<{ payer_profile_id: string | null; amount: string }>(
        "select payer_profile_id, amount from public.payments where id = $1",
        [id],
      );
      expect(p).toEqual({ payer_profile_id: null, amount: "5000.00" });
      // the staff member who recorded it can be removed too
      await db.q("delete from auth.users where id = $1", [acc]);
      expect((await db.one<{ n: string }>("select count(*) as n from public.payments where id = $1", [id])).n).toBe(
        "1",
      );
    }));
});
