import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx, type Db } from "./helpers";

afterAll(() => pool.end());

const OFFICE = "00000000-0000-4000-8000-000000000001";

async function planId(db: Db, code: string) {
  await db.act({ kind: "superuser" });
  return (await db.one<{ id: string }>("select id from public.subscription_plans where code = $1", [code])).id;
}

async function quota(db: Db) {
  return (await db.one<{ q: { used: number; limit: number; plan: string } }>("select public.ai_quota() as q")).q;
}

describe("AI usage ledger and quotas", () => {
  it("ai_begin reserves within the free plan and blocks once the monthly limit is reached", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act({ kind: "superuser" });
      await db.q(
        `insert into public.ai_usage (office_id, profile_id, tool, provider, model, status)
         select $1, $2, 'summarize', 'claude', 'm', 'ok' from generate_series(1, 19)`,
        [OFFICE, s],
      );
      await db.act(user(s));
      expect(await quota(db)).toMatchObject({ used: 19, limit: 20, plan: "free" });
      const first = await db.one<{ id: string | null }>("select public.ai_begin('summarize', 'claude', 'm') as id");
      expect(first.id).not.toBeNull();
      const second = await db.one<{ id: string | null }>("select public.ai_begin('summarize', 'claude', 'm') as id");
      expect(second.id).toBeNull();
      const rows = await db.q<{ status: string; error_code: string | null }>(
        "select status, error_code from public.ai_usage where profile_id = $1 and status in ('pending','blocked') order by id",
        [s],
      );
      expect(rows).toEqual([
        { status: "pending", error_code: null },
        { status: "blocked", error_code: "quota_exceeded" },
      ]);
      // errors and blocked attempts do not consume quota; pending reservations do
      expect((await quota(db)).used).toBe(20);
    }));

  it("users cannot write the ledger or report their own usage; only the service role finishes a reservation once", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      expect(
        (
          await db.tryQ(
            "insert into public.ai_usage (office_id, profile_id, tool, provider, model) values ($1, $2, 't', 'p', 'm')",
            [OFFICE, s],
          )
        )?.code,
      ).toBe("42501");
      const { id } = await db.one<{ id: string }>("select public.ai_begin('translate', 'claude', 'm') as id");
      const finish = "select public.ai_finish($1, 'ok', 'm2', 100, 50, 0, 0, 0.0014, 'req_1')";
      expect((await db.tryQ(finish, [id]))?.code).toBe("42501");
      expect((await db.tryQ("update public.ai_usage set status = 'ok', cost_usd = 0 where id = $1", [id]))?.code).toBe(
        "42501",
      );
      await db.act({ kind: "service_role" });
      await db.q(finish, [id]);
      expect((await db.tryQ(finish, [id]))?.code).toBe("P0002");
      await db.act(user(s));
      const row = await db.one<{ status: string; model: string; input_tokens: number; cost_usd: string }>(
        "select status, model, input_tokens, cost_usd from public.ai_usage where id = $1",
        [id],
      );
      expect(row).toEqual({ status: "ok", model: "m2", input_tokens: 100, cost_usd: "0.001400" });
    }));

  it("staff without ai.use cannot reserve AI usage; the office report needs reports.view", () =>
    withTx(async (db) => {
      const emp = await db.createStaff("employee");
      await db.act(user(emp, "aal2"));
      expect((await db.tryQ("select public.ai_begin('summarize', 'claude', 'm')"))?.code).toBe("42501");
      expect(await db.q("select * from public.ai_usage_report(current_date, current_date)")).toEqual([]);

      const s = await db.createUser();
      await db.act(user(s));
      await db.q("select public.ai_begin('summarize', 'claude', 'm')");
      const acc = await db.createStaff("accountant");
      await db.act(user(acc, "aal2"));
      const rep = await db.q<{ tool: string; requests: string }>(
        "select tool, requests from public.ai_usage_report(current_date - 1, current_date + 1)",
      );
      expect(rep).toEqual([{ tool: "summarize", requests: "0" }]); // pending is not yet a completed request
    }));
});

describe("subscriptions", () => {
  it("free plan switches instantly; paid plan goes through an invoice that activates on confirmed payment", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const researcher = await planId(db, "researcher");
      const free = await planId(db, "free");
      await db.act(user(s));
      expect(
        (await db.one<{ r: { kind: string } }>("select public.portal_choose_plan($1, 'monthly') as r", [free])).r,
      ).toEqual({ kind: "activated" });

      const { r } = await db.one<{ r: { kind: string; invoice_id: string } }>(
        "select public.portal_choose_plan($1, 'monthly') as r",
        [researcher],
      );
      expect(r.kind).toBe("invoice");
      const inv = await db.one<{ total: string; status: string }>(
        "select total, status from public.invoices where id = $1",
        [r.invoice_id],
      );
      expect(inv).toEqual({ total: "15000.00", status: "issued" });

      // another student cannot pay this invoice
      const other = await db.createUser();
      await db.act(user(other));
      expect(
        (
          await db.tryQ(
            "select public.portal_submit_subscription_payment($1, 'bank_transfer', 'TRX-1', null, 'idem-key-x1')",
            [r.invoice_id],
          )
        )?.code,
      ).toBe("P0002");

      await db.act(user(s));
      const { id: payment } = await db.one<{ id: string }>(
        "select public.portal_submit_subscription_payment($1, 'bank_transfer', 'TRX-1', null, 'idem-key-s1') as id",
        [r.invoice_id],
      );
      // double submission while pending is rejected
      expect(
        (
          await db.tryQ(
            "select public.portal_submit_subscription_payment($1, 'bank_transfer', 'TRX-2', null, 'idem-key-s2')",
            [r.invoice_id],
          )
        )?.code,
      ).toBe("23514");
      // cannot switch plan while a payment is pending on the open invoice
      expect((await db.tryQ("select public.portal_choose_plan($1, 'yearly')", [researcher]))?.code).toBe("23514");
      expect((await quota(db)).plan).toBe("free");

      const mgr = await db.createStaff("accountant");
      await db.act(user(mgr, "aal2"));
      await db.q("update public.payments set status = 'confirmed' where id = $1", [payment]);

      await db.act(user(s));
      expect(await quota(db)).toMatchObject({ plan: "researcher", limit: 300 });
      const subs = await db.q<{ status: string }>(
        "select status from public.subscriptions where profile_id = $1 order by created_at, status",
        [s],
      );
      expect(subs.map((x) => x.status).sort()).toEqual(["active", "cancelled"]);
      const notes = await db.q<{ type: string }>(
        "select type from public.notifications where recipient_id = $1 and type = 'subscription.activated'",
        [s],
      );
      expect(notes).toHaveLength(1);
    }));

  it("expired subscriptions fall back to the free plan; students cannot edit plans or subscriptions", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const pro = await planId(db, "pro");
      const mgr = await db.createStaff("office_manager");
      await db.act(user(mgr, "aal2"));
      const { id } = await db.one<{ id: string }>(
        "select public.admin_grant_subscription($1, $2, 'monthly', 1) as id",
        [s, pro],
      );
      await db.act(user(s));
      expect((await quota(db)).limit).toBe(1500);
      await db.q("update public.subscriptions set current_period_end = now() + interval '10 years' where id = $1", [
        id,
      ]);
      await db.q("update public.subscription_plans set ai_requests_monthly = 999999");
      await db.act({ kind: "superuser" });
      expect(
        (
          await db.one<{ c: string }>(
            "select count(*) as c from public.subscription_plans where ai_requests_monthly = 999999",
          )
        ).c,
      ).toBe("0");
      await db.q(
        "update public.subscriptions set current_period_start = now() - interval '2 months', current_period_end = now() - interval '1 day' where id = $1",
        [id],
      );
      await db.act(user(s));
      expect(await quota(db)).toMatchObject({ plan: "free", limit: 20 });
      expect((await db.tryQ("select public.admin_grant_subscription($1, $2, 'monthly', 1)", [s, pro]))?.code).toBe(
        "42501",
      );
      await db.act(user(mgr, "aal2"));
      expect((await db.one<{ n: number }>("select public.expire_subscriptions() as n")).n).toBe(1);
    }));
});

describe("chat with documents (RAG)", () => {
  async function studentDoc(db: Db, owner: string, consent: boolean) {
    await db.act(user(owner));
    const { id } = await db.one<{ id: string }>(
      `insert into public.documents (title, owner_profile_id, visibility, category, ai_processing_consent)
       values ('My thesis', $1, 'customer', 'research', $2) returning id`,
      [owner, consent],
    );
    const { id: version } = await db.one<{ id: string }>(
      `insert into public.document_versions (document_id, version, storage_path, file_name, mime_type, size_bytes)
       values ($1, 1, $2, 't.pdf', 'application/pdf', 100) returning id`,
      [id, `${OFFICE}/portal/${owner}/${id}/t.pdf`],
    );
    await db.act({ kind: "service_role" });
    await db.q(
      `insert into public.document_chunks (office_id, document_version_id, chunk_index, page_number, content)
       values ($1, $2, 0, 1, 'Introduction to climate adaptation in Iraq — التكيف المناخي في العراق'),
              ($1, $2, 1, 7, 'Water scarcity in the Tigris basin and agriculture')`,
      [OFFICE, version],
    );
    await db.q("update public.documents set ai_status = 'ready' where id = $1", [id]);
    return id;
  }

  it("retrieval respects consent and ownership; lexical match carries page numbers", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const other = await db.createUser();
      const doc = await studentDoc(db, s, true);
      await db.act(user(s));
      const rows = await db.q<{ page_number: number }>(
        "select page_number from public.match_document_chunks($1, 'Tigris water', null, 5)",
        [doc],
      );
      expect(rows.map((r) => r.page_number)).toEqual([7]);
      // natural questions: any meaningful word counts, best match first (not AND of every word)
      const natural = await db.q<{ page_number: number }>(
        "select page_number from public.match_document_chunks($1, 'How much water was available for agriculture?', null, 5)",
        [doc],
      );
      expect(natural[0]?.page_number).toBe(7);
      const arabic = await db.q<{ page_number: number }>(
        "select page_number from public.match_document_chunks($1, 'ما أثر التكيف المناخي في العراق؟', null, 5)",
        [doc],
      );
      expect(arabic.map((r) => r.page_number)).toEqual([1]);
      const fallback = await db.q("select * from public.match_document_chunks($1, 'zzzz', null, 5)", [doc]);
      expect(fallback).toHaveLength(2);
      await db.act(user(other));
      expect(await db.q("select * from public.match_document_chunks($1, 'Tigris', null, 5)", [doc])).toEqual([]);
    }));

  it("processing state is server-only; withdrawing consent deletes derived chunks", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const other = await db.createUser();
      const doc = await studentDoc(db, s, true);
      await db.act(user(s));
      expect((await db.tryQ("update public.documents set ai_status = 'failed' where id = $1", [doc]))?.code).toBe(
        "42501",
      );
      await db.act(user(other));
      await db.q("update public.documents set ai_processing_consent = false where id = $1", [doc]); // RLS: 0 rows
      await db.act(user(s));
      expect(await db.q("select 1 from public.document_chunks")).toHaveLength(2);
      await db.q("update public.documents set ai_processing_consent = false where id = $1", [doc]);
      expect(await db.q("select 1 from public.document_chunks")).toHaveLength(0);
      const d = await db.one<{ ai_status: string }>("select ai_status from public.documents where id = $1", [doc]);
      expect(d.ai_status).toBe("none");
      expect(await db.q("select * from public.match_document_chunks($1, 'Tigris', null, 5)", [doc])).toEqual([]);
    }));

  it("new documents always start unprocessed", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      const d = await db.one<{ ai_status: string }>(
        `insert into public.documents (title, owner_profile_id, visibility, ai_status)
         values ('x', $1, 'customer', 'ready') returning ai_status`,
        [s],
      );
      expect(d.ai_status).toBe("none");
    }));
});
