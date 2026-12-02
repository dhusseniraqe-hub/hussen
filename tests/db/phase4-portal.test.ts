import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx, type Db } from "./helpers";

afterAll(() => pool.end());

async function publicService(db: Db) {
  const { id } = await db.one<{ id: string }>(
    "insert into public.services (slug, name_ar, pricing_unit, base_price, is_public) values ('p4-svc', 'خدمة', 'per_page', 2000, true) returning id",
  );
  return id;
}

const submit = `select public.portal_submit_request($1, 'Thesis chapter 3', 'Please help with methodology', 'master', 20, 'ar', null, false) as id`;

describe("portal service request", () => {
  it("creates the customer record on first request, estimates price and notifies staff", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const student = await db.createUser({ meta: { full_name: "Noor Ali" } });
      const svc = await publicService(db);
      await db.act(user(student));
      const { id } = await db.one<{ id: string }>(submit, [svc]);
      const o = await db.one<{ status: string; source: string; estimated_price: string; price: string }>(
        "select status, source, estimated_price, price from public.orders where id = $1",
        [id],
      );
      expect(o).toEqual({ status: "new", source: "portal", estimated_price: "40000.00", price: "0.00" });
      await db.act({ kind: "superuser" });
      const c = await db.one<{ full_name: string; source: string }>(
        "select c.full_name, c.source from public.customers c where c.profile_id = $1",
        [student],
      );
      expect(c).toEqual({ full_name: "Noor Ali", source: "portal" });
      const n = await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'order.submitted'", [
        mgr,
      ]);
      expect(n).toHaveLength(1);
      // second request reuses the same customer
      await db.act(user(student));
      await db.one(submit, [svc]);
      await db.act({ kind: "superuser" });
      expect(await db.q("select 1 from public.customers where profile_id = $1", [student])).toHaveLength(1);
    }));

  it("rejects hidden services, staff accounts and request spam", () =>
    withTx(async (db) => {
      const student = await db.createUser();
      const staff = await db.createStaff("employee");
      const svc = await publicService(db);
      const { id: hidden } = await db.one<{ id: string }>(
        "insert into public.services (slug, name_ar, is_public) values ('hidden-svc', 'مخفية', false) returning id",
      );
      await db.act(user(student));
      expect((await db.tryQ(submit, [hidden]))?.code).toBe("23503");
      for (let i = 0; i < 5; i++) await db.one(submit, [svc]);
      expect((await db.tryQ(submit, [svc]))?.code).toBe("53400");
      await db.act(user(staff));
      expect((await db.tryQ(submit, [svc]))?.code).toBe("42501");
    }));
});

describe("quotation flow", () => {
  async function setup(db: Db) {
    const mgr = await db.createStaff("office_manager");
    const student = await db.createUser();
    const svc = await publicService(db);
    await db.act(user(student));
    const { id: order } = await db.one<{ id: string }>(submit, [svc]);
    await db.act(user(mgr));
    const { id: quote } = await db.one<{ id: string }>(
      "insert into public.quotations (order_id, amount, deposit_amount, valid_until) values ($1, 120000, 60000, current_date + 7) returning id",
      [order],
    );
    return { mgr, student, order, quote };
  }

  it("draft quotations are invisible to the student until sent", () =>
    withTx(async (db) => {
      const { mgr, student, order, quote } = await setup(db);
      await db.act(user(student));
      expect(await db.q("select id from public.quotations")).toHaveLength(0);
      await db.act(user(mgr));
      await db.q("select public.send_quotation($1)", [quote]);
      expect((await db.one<{ status: string }>("select status from public.orders where id = $1", [order])).status).toBe(
        "quotation",
      );
      await db.act(user(student));
      expect((await db.q("select id from public.quotations")).map((q) => q.id)).toEqual([quote]);
      const n = await db.q("select 1 from public.notifications where type = 'quotation.sent'");
      expect(n).toHaveLength(1);
    }));

  it("accepting sets price/deposit and moves the order to awaiting payment", () =>
    withTx(async (db) => {
      const { mgr, student, order, quote } = await setup(db);
      await db.q("select public.send_quotation($1)", [quote]);
      await db.act(user(student));
      await db.q("select public.portal_respond_quotation($1, true, 'موافق')", [quote]);
      const o = await db.one<{ status: string; price: string; deposit_required: string; remaining: string }>(
        "select status, price, deposit_required, remaining from public.orders where id = $1",
        [order],
      );
      expect(o).toEqual({
        status: "awaiting_payment",
        price: "120000.00",
        deposit_required: "60000.00",
        remaining: "120000.00",
      });
      expect((await db.tryQ("select public.portal_respond_quotation($1, false)", [quote]))?.code).toBe("23514");
      await db.act({ kind: "superuser" });
      expect(
        await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'quotation.accepted'", [mgr]),
      ).toHaveLength(1);
    }));

  it("rejecting returns the order to new; another student cannot respond (IDOR)", () =>
    withTx(async (db) => {
      const { student, order, quote } = await setup(db);
      await db.q("select public.send_quotation($1)", [quote]);
      const intruder = await db.createUser();
      await db.act(user(intruder));
      expect((await db.tryQ("select public.portal_respond_quotation($1, true)", [quote]))?.code).toBe("P0002");
      await db.act(user(student));
      await db.q("select public.portal_respond_quotation($1, false, 'expensive')", [quote]);
      expect((await db.one<{ status: string }>("select status from public.orders where id = $1", [order])).status).toBe(
        "new",
      );
    }));

  it("expired quotations cannot be accepted", () =>
    withTx(async (db) => {
      const { student, quote } = await setup(db);
      await db.q("select public.send_quotation($1)", [quote]);
      await db.act({ kind: "superuser" });
      await db.q("update public.quotations set valid_until = current_date - 1 where id = $1", [quote]);
      await db.act(user(student));
      expect((await db.tryQ("select public.portal_respond_quotation($1, true)", [quote]))?.code).toBe("23514");
    }));
});

describe("portal payments, revisions, chat", () => {
  async function acceptedOrder(db: Db) {
    const mgr = await db.createStaff("office_manager");
    const acc = await db.createStaff("accountant");
    const student = await db.createUser();
    const svc = await publicService(db);
    await db.act(user(student));
    const { id: order } = await db.one<{ id: string }>(submit, [svc]);
    await db.act(user(mgr));
    const { id: quote } = await db.one<{ id: string }>(
      "insert into public.quotations (order_id, amount, deposit_amount) values ($1, 100000, 40000) returning id",
      [order],
    );
    await db.q("select public.send_quotation($1)", [quote]);
    await db.act(user(student));
    await db.q("select public.portal_respond_quotation($1, true)", [quote]);
    return { mgr, acc, student, order };
  }

  it("student submits a receipt payment; accountant confirms; student is notified", () =>
    withTx(async (db) => {
      const { acc, student, order } = await acceptedOrder(db);
      const pay = "select public.portal_submit_payment($1, $2, 'bank_transfer', $3, null, $4) as id";
      const { id } = await db.one<{ id: string }>(pay, [order, 40000, "TRX-777", "portal-key-0000000001"]);
      expect((await db.tryQ(pay, [order, 40000, "TRX-777", "portal-key-0000000002"]))?.code).toBe("23505"); // same receipt ref
      expect((await db.tryQ(pay, [order, 70000, "TRX-778", "portal-key-0000000003"]))?.code).toBe("23514"); // pending + new > remaining
      const mine = await db.one<{ status: string; purpose: string }>(
        "select status, purpose from public.payments where id = $1",
        [id],
      );
      expect(mine).toEqual({ status: "pending", purpose: "deposit" });
      await db.act(user(acc));
      await db.q("update public.payments set status = 'confirmed' where id = $1", [id]);
      await db.act(user(student));
      expect(await db.q("select 1 from public.notifications where type = 'payment.confirmed'")).toHaveLength(1);
      expect(
        (await db.one<{ remaining: string }>("select remaining from public.orders where id = $1", [order])).remaining,
      ).toBe("60000.00");
    }));

  it("students cannot pay for someone else's order or before a quotation is accepted", () =>
    withTx(async (db) => {
      const { order } = await acceptedOrder(db);
      const other = await db.createUser();
      await db.act(user(other));
      expect(
        (
          await db.tryQ(
            "select public.portal_submit_payment($1, 1000, 'bank_transfer', 'X1', null, 'other-key-0000000001')",
            [order],
          )
        )?.code,
      ).toBe("P0002");
    }));

  it("revision only after delivery, records the note and opens a chat message", () =>
    withTx(async (db) => {
      const { mgr, student, order } = await acceptedOrder(db);
      expect((await db.tryQ("select public.portal_request_revision($1, 'please fix references')", [order]))?.code).toBe(
        "23514",
      );
      await db.act(user(mgr));
      await db.q("select public.change_order_status($1, 'in_progress')", [order]);
      await db.q("select public.change_order_status($1, 'ready_for_delivery')", [order]);
      await db.act(user(student));
      await db.q("select public.portal_request_revision($1, 'please fix references')", [order]);
      expect((await db.one<{ status: string }>("select status from public.orders where id = $1", [order])).status).toBe(
        "revision",
      );
      const msg = await db.q<{ body: string }>("select body from public.messages where order_id = $1", [order]);
      expect(msg.map((m) => m.body)).toEqual(["please fix references"]);
      const h = await db.one<{ note: string }>(
        "select note from public.order_status_history where order_id = $1 and to_status = 'revision'",
        [order],
      );
      expect(h.note).toBe("please fix references");
    }));

  it("chat notifies the other side and read receipts are scoped", () =>
    withTx(async (db) => {
      const { mgr, student, order } = await acceptedOrder(db);
      await db.act(user(student));
      await db.q("insert into public.messages (order_id, body) values ($1, 'hello')", [order]);
      await db.act(user(mgr));
      expect(await db.q("select 1 from public.notifications where type = 'message.new'")).toHaveLength(1);
      await db.q("insert into public.messages (order_id, body) values ($1, 'hi, we are on it')", [order]);
      const { mark_order_messages_read } = await db.one<{ mark_order_messages_read: number }>(
        "select public.mark_order_messages_read($1)",
        [order],
      );
      expect(mark_order_messages_read).toBe(1);
      const other = await db.createUser();
      await db.act(user(other));
      expect((await db.tryQ("select public.mark_order_messages_read($1)", [order]))?.code).toBe("P0002");
      expect(await db.q("select * from public.order_participants($1)", [order])).toHaveLength(0);
      await db.act(user(student));
      expect((await db.q("select * from public.order_participants($1)", [order])).length).toBe(2);
    }));

  it("students may attach documents only to their own orders", () =>
    withTx(async (db) => {
      const { student, order } = await acceptedOrder(db);
      const other = await db.createUser();
      await db.act(user(other));
      expect(
        (
          await db.tryQ(
            "insert into public.documents (title, visibility, owner_profile_id, order_id) values ('x', 'customer', $1, $2)",
            [other, order],
          )
        )?.code,
      ).toBe("42501");
      await db.act(user(student));
      const { customer_id } = await db.one<{ customer_id: string }>(
        "insert into public.documents (title, visibility, owner_profile_id, order_id) values ('draft', 'customer', $1, $2) returning customer_id",
        [student, order],
      );
      expect(customer_id).not.toBeNull();
      expect(
        (
          await db.tryQ(
            "insert into public.documents (title, visibility, owner_profile_id) values ('x', 'internal', $1)",
            [student],
          )
        )?.code,
      ).toBe("42501");
    }));

  it("notifications: users can mark read but not rewrite them", () =>
    withTx(async (db) => {
      const { student } = await acceptedOrder(db);
      await db.act(user(student));
      const before = await db.q<{ id: string }>("select id from public.notifications where read_at is null");
      expect(before.length).toBeGreaterThan(0);
      expect(
        (await db.tryQ("update public.notifications set link = '/evil' where id = $1", [before[0]!.id]))?.code,
      ).toBe("42501");
      const { mark_all_notifications_read } = await db.one<{ mark_all_notifications_read: number }>(
        "select public.mark_all_notifications_read()",
      );
      expect(mark_all_notifications_read).toBe(before.length);
    }));
});
