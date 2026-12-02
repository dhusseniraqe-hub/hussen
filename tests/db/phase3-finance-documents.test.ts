import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

const pay = `insert into public.payments (order_id, customer_id, amount, method, idempotency_key, status)
             values ($1, $2, $3, 'cash', $4, $5) returning id`;

describe("invoices from orders", () => {
  it("creates an invoice from the order and counts earlier order payments", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 200000 });
      await db.act(user(acc));
      await db.q(pay, [order, cust, 50000, "deposit-0001", "confirmed"]); // deposit before invoicing
      const { create_invoice_from_order: inv } = await db.one<{ create_invoice_from_order: string }>(
        "select public.create_invoice_from_order($1, current_date + 7, 'first invoice')",
        [order],
      );
      const i = await db.one<{
        total: string;
        amount_paid: string;
        balance: string;
        status: string;
        invoice_number: string;
      }>("select total, amount_paid, balance, status, invoice_number from public.invoices where id = $1", [inv]);
      expect(i).toMatchObject({
        total: "200000.00",
        amount_paid: "50000.00",
        balance: "150000.00",
        status: "partially_paid",
      });
      expect(i.invoice_number).toMatch(/^INV-\d{4}-\d{6}$/);

      // a later payment on the order also settles the invoice
      await db.q(pay, [order, cust, 150000, "final-0001", "confirmed"]);
      const after = await db.one<{ status: string; balance: string }>(
        "select status, balance from public.invoices where id = $1",
        [inv],
      );
      expect(after).toEqual({ status: "paid", balance: "0.00" });
    }));

  it("allows only one active invoice per order and never for cancelled orders", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const mgr = await db.createStaff("office_manager");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.act(user(acc));
      await db.q("select public.create_invoice_from_order($1)", [order]);
      expect((await db.tryQ("select public.create_invoice_from_order($1)", [order]))?.code).toBe("23505");

      const other = await db.createOrder(cust);
      await db.act(user(mgr));
      await db.q("select public.change_order_status($1, 'cancelled', null, 'no longer needed')", [other]);
      await db.act(user(acc));
      expect((await db.tryQ("select public.create_invoice_from_order($1)", [other]))?.code).toBe("23514");
    }));

  it("a paid invoice cannot be voided; an unpaid one can, and a new one may then be issued", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 100000 });
      await db.act(user(acc));
      const { create_invoice_from_order: inv } = await db.one<{ create_invoice_from_order: string }>(
        "select public.create_invoice_from_order($1)",
        [order],
      );
      await db.q("update public.invoices set status = 'void' where id = $1", [inv]);
      const { create_invoice_from_order: inv2 } = await db.one<{ create_invoice_from_order: string }>(
        "select public.create_invoice_from_order($1)",
        [order],
      );
      await db.q(pay, [order, cust, 1000, "void-test-0001", "confirmed"]);
      expect((await db.tryQ("update public.invoices set status = 'void' where id = $1", [inv2]))?.code).toBe("23514");
    }));

  it("employees cannot create invoices", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const order = await db.createOrder(await db.createCustomer(), { assignedTo: emp });
      await db.act(user(emp));
      expect((await db.tryQ("select public.create_invoice_from_order($1)", [order]))?.code).toBe("42501");
    }));
});

describe("salaries", () => {
  it("generates one salary expense per active employee per month, idempotently", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      await db.q(
        `insert into public.employees (full_name, base_salary) values ('Ali Salman', 900000), ('Huda Kareem', 750000);
         insert into public.employees (full_name, base_salary, is_active) values ('Former Staff', 500000, false);
         insert into public.employees (full_name) values ('No Salary')`,
      );
      await db.act(user(acc));
      const first = await db.one<{ generate_salaries: number }>("select public.generate_salaries('2026-11-15')");
      expect(first.generate_salaries).toBe(2);
      const again = await db.one<{ generate_salaries: number }>("select public.generate_salaries('2026-11-01')");
      expect(again.generate_salaries).toBe(0);
      const rows = await db.q<{ salary_period: Date; amount: string }>(
        "select salary_period, amount from public.expenses where category = 'salary' order by amount",
      );
      expect(rows.map((r) => r.amount)).toEqual(["750000.00", "900000.00"]);
    }));
});

describe("salaries permission", () => {
  it("only expenses.write holders can generate salaries", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      await db.q("insert into public.employees (full_name, base_salary) values ('Ali Salman', 900000)");
      await db.act(user(emp));
      expect((await db.tryQ("select public.generate_salaries('2026-11-01')"))?.code).toBe("42501");
    }));
});

describe("documents", () => {
  it("versions are numbered server-side and start unscanned", () =>
    withTx(async (db) => {
      const spec = await db.createStaff("academic_specialist");
      await db.act(user(spec));
      const { office } = await db.one<{ office: string }>("select private.current_office_id()::text as office");
      const { id: doc } = await db.one<{ id: string }>(
        "insert into public.documents (title, category) values ('Thesis draft', 'thesis') returning id",
      );
      const add = (n: number) =>
        db.one<{ version: number }>(
          "select version from public.add_document_version($1, $2, 'draft.pdf', 'application/pdf', 1024)",
          [doc, `${office}/office/${doc}/v${n}-x.pdf`],
        );
      expect((await add(1)).version).toBe(1);
      expect((await add(2)).version).toBe(2);
      const v = await db.q<{ scan_status: string; uploaded_by: string }>(
        "select scan_status, uploaded_by from public.document_versions where document_id = $1",
        [doc],
      );
      expect(v.every((r) => r.scan_status === "pending" && r.uploaded_by === spec)).toBe(true);
      const d = await db.one<{ current_version: number }>(
        "select current_version from public.documents where id = $1",
        [doc],
      );
      expect(d.current_version).toBe(2);
    }));

  it("users cannot self-certify a scan or point a version at another office/user path", () =>
    withTx(async (db) => {
      const spec = await db.createStaff("academic_specialist");
      const student = await db.createUser();
      await db.act(user(spec));
      const { office } = await db.one<{ office: string }>("select private.current_office_id()::text as office");
      const { id: doc } = await db.one<{ id: string }>(
        "insert into public.documents (title) values ('X') returning id",
      );
      await db.q(
        `insert into public.document_versions (document_id, version, storage_path, file_name, mime_type, size_bytes, scan_status)
         values ($1, 1, $2, 'a.pdf', 'application/pdf', 10, 'clean')`,
        [doc, `${office}/office/${doc}/a.pdf`],
      );
      const v = await db.one<{ scan_status: string }>(
        "select scan_status from public.document_versions where document_id = $1",
        [doc],
      );
      expect(v.scan_status).toBe("pending");
      // cannot update scan status afterwards (no update policy / grant)
      await db.q("update public.document_versions set scan_status = 'clean' where document_id = $1", [doc]);
      expect(
        (
          await db.one<{ scan_status: string }>(
            "select scan_status from public.document_versions where document_id = $1",
            [doc],
          )
        ).scan_status,
      ).toBe("pending");
      expect(
        (
          await db.tryQ("select * from public.add_document_version($1, $2, 'b.pdf', 'application/pdf', 10)", [
            doc,
            `00000000-0000-4000-8000-00000000dead/office/${doc}/b.pdf`,
          ])
        )?.code,
      ).toBe("23514");
      expect(
        (
          await db.tryQ("select * from public.add_document_version($1, $2, 'b.pdf', 'application/pdf', 10)", [
            doc,
            `${office}/portal/${student}/b.pdf`,
          ])
        )?.code,
      ).toBe("42501");
    }));

  it("rejects disallowed file types and oversize files", () =>
    withTx(async (db) => {
      const spec = await db.createStaff("academic_specialist");
      await db.act(user(spec));
      const { office } = await db.one<{ office: string }>("select private.current_office_id()::text as office");
      const { id: doc } = await db.one<{ id: string }>(
        "insert into public.documents (title) values ('Y') returning id",
      );
      const path = `${office}/office/${doc}/z`;
      expect(
        (
          await db.tryQ("select * from public.add_document_version($1, $2, 'x.exe', 'application/x-msdownload', 10)", [
            doc,
            path,
          ])
        )?.code,
      ).toBe("23514");
      expect(
        (
          await db.tryQ("select * from public.add_document_version($1, $2, 'x.pdf', 'application/pdf', 60000000)", [
            doc,
            path + "2",
          ])
        )?.code,
      ).toBe("23514");
    }));

  it("students see only their own documents and customer-visible files of their orders", () =>
    withTx(async (db) => {
      const a = await db.createUser();
      const b = await db.createUser();
      const custA = await db.createCustomer(a);
      await db.q(
        "insert into public.documents (title, visibility, customer_id) values ('Final for A', 'customer', $1), ('Internal A', 'internal', $1)",
        [custA],
      );
      await db.q(
        "insert into public.documents (title, visibility, owner_profile_id) values ('B upload', 'customer', $1)",
        [b],
      );
      await db.act(user(a));
      const titles = (await db.q<{ title: string }>("select title from public.documents")).map((d) => d.title);
      expect(titles).toEqual(["Final for A"]);
    }));
});

describe("calendar & reports", () => {
  it("calendar feed merges events, order deadlines and task due dates", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust);
      await db.q("update public.orders set due_date = current_date + 3 where id = $1", [order]);
      await db.q("insert into public.tasks (title, due_at) values ('Call student', now() + interval '1 day')");
      await db.q(
        "insert into public.calendar_events (title, type, starts_at) values ('Consultation', 'consultation', now() + interval '2 days')",
      );
      await db.act(user(mgr));
      const kinds = (
        await db.q<{ kind: string }>(
          "select kind from public.calendar_feed(now() - interval '1 day', now() + interval '10 days')",
        )
      ).map((r) => r.kind);
      expect(kinds.sort()).toEqual(["event", "order_due", "task_due"]);
    }));

  it("finance report sums confirmed payments, refunds and expenses in range", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 500000 });
      await db.act(user(acc));
      await db.q(pay, [order, cust, 100000, "rep-0001", "confirmed"]);
      const { id } = await db.one<{ id: string }>(pay, [order, cust, 50000, "rep-0002", "confirmed"]);
      await db.q("update public.payments set status = 'refunded' where id = $1", [id]);
      await db.q("insert into public.expenses (category, description, amount) values ('rent', 'Rent', 70000)");
      const r = await db.one<{ report_finance: Record<string, unknown> }>(
        "select public.report_finance(current_date - 1, current_date + 1)",
      );
      expect(r.report_finance).toMatchObject({
        revenue: 100000,
        refunded: 50000,
        expenses: 70000,
        receivables: 400000,
      });
    }));

  it("employees get empty finance figures (RLS-scoped report)", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 500000 });
      await db.q(pay, [order, cust, 100000, "rep-emp-1", "confirmed"]);
      await db.act(user(emp));
      const r = await db.one<{ report_finance: { revenue: number } }>(
        "select public.report_finance(current_date - 1, current_date + 1)",
      );
      expect(r.report_finance.revenue).toBe(0);
    }));

  it("customer statement keeps a running balance", () =>
    withTx(async (db) => {
      const acc = await db.createStaff("accountant");
      const cust = await db.createCustomer();
      const order = await db.createOrder(cust, { price: 300000 });
      await db.act(user(acc));
      await db.q(pay, [order, cust, 100000, "stmt-0001", "confirmed"]);
      const rows = await db.q<{ kind: string; balance: string }>(
        "select kind, balance from public.customer_statement($1)",
        [cust],
      );
      expect(rows.map((r) => [r.kind, r.balance])).toEqual([
        ["order", "300000.00"],
        ["payment", "200000.00"],
      ]);
    }));
});
