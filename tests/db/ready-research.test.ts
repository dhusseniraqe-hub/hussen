import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx, type Db } from "./helpers";

afterAll(() => pool.end());

const OFFICE = "00000000-0000-4000-8000-000000000001";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** An office document with one clean .docx version (as the upload pipeline would leave it). */
async function officeFile(db: Db, uploader: string): Promise<string> {
  await db.act({ kind: "superuser" });
  const { id } = await db.one<{ id: string }>(
    "insert into public.documents (office_id, title, category, owner_profile_id) values ($1, 'Ready file', 'research', $2) returning id",
    [OFFICE, uploader],
  );
  await db.q(
    `insert into public.document_versions (document_id, version, storage_path, file_name, mime_type, size_bytes, uploaded_by, scan_status)
     values ($1, 1, $2, 'research.docx', $3, 1000, $4, 'clean')`,
    [id, `${OFFICE}/office/${id}/v1.docx`, DOCX, uploader],
  );
  await db.q("update public.documents set current_version = 1 where id = $1", [id]);
  return id;
}

async function createItem(db: Db, mgr: string, opts: { publish?: boolean; doc?: string | null } = {}) {
  await db.act(user(mgr, "aal2"));
  const { id } = await db.one<{ id: string }>(
    `insert into public.ready_research (title, field, summary, price, document_id, is_published, created_by)
     values ('أثر التعليم الإلكتروني', 'التربية', 'ملخص البحث الجاهز للاختبار', 25000, $1, $2, $3) returning id`,
    [opts.doc ?? null, opts.publish ?? false, mgr],
  );
  return id;
}

describe("ready-made research store", () => {
  it("catalogue staff manage items; publishing needs an uploaded file; anon sees published items only", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const draft = await createItem(db, mgr);
      // cannot publish without a file
      expect((await db.tryQ("update public.ready_research set is_published = true where id = $1", [draft]))?.code).toBe(
        "23514",
      );
      const doc = await officeFile(db, mgr);
      const live = await createItem(db, mgr, { publish: true, doc });

      await db.act({ kind: "anon" });
      const seen = await db.q<{ id: string }>("select id from public.ready_research");
      expect(seen.map((r) => r.id)).toEqual([live]);
      expect(
        (await db.tryQ("insert into public.ready_research (title, summary, price) values ('x', 'y', 1)"))?.code,
      ).toBe("42501");

      // students can read the catalogue but not edit it
      const s = await db.createUser();
      await db.act(user(s));
      expect(await db.q("update public.ready_research set price = 1 where id = $1 returning id", [live])).toHaveLength(
        0,
      );
      expect(await db.q("select id from public.ready_research where id = $1", [draft])).toHaveLength(0);
    }));

  it("purchase: invoice → receipt → accountant confirms → permanent download access", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const doc = await officeFile(db, mgr);
      const item = await createItem(db, mgr, { publish: true, doc });
      const s = await db.createUser();
      const other = await db.createUser();

      await db.act(user(s));
      // nothing to download before buying
      expect(await db.q("select * from public.ready_research_file($1)", [item])).toHaveLength(0);
      const { r } = await db.one<{ r: { kind: string; invoice_id: string } }>(
        "select public.portal_buy_ready_research($1) as r",
        [item],
      );
      expect(r.kind).toBe("invoice");
      // a second click reuses the same open invoice
      const again = await db.one<{ r: { invoice_id: string } }>("select public.portal_buy_ready_research($1) as r", [
        item,
      ]);
      expect(again.r.invoice_id).toBe(r.invoice_id);
      const inv = await db.one<{ total: string; status: string; ready_research_id: string }>(
        "select total, status, ready_research_id from public.invoices where id = $1",
        [r.invoice_id],
      );
      expect(inv).toEqual({ total: "25000.00", status: "issued", ready_research_id: item });

      // another student can neither pay this invoice nor download the file
      await db.act(user(other));
      expect(
        (
          await db.tryQ(
            "select public.portal_submit_ready_research_payment($1, 'bank_transfer', 'TRX-1', null, 'idem-rr-x1')",
            [r.invoice_id],
          )
        )?.code,
      ).toBe("P0002");

      await db.act(user(s));
      const { id: payment } = await db.one<{ id: string }>(
        "select public.portal_submit_ready_research_payment($1, 'bank_transfer', 'TRX-1', null, 'idem-rr-s1') as id",
        [r.invoice_id],
      );
      expect(
        (
          await db.tryQ(
            "select public.portal_submit_ready_research_payment($1, 'bank_transfer', 'TRX-2', null, 'idem-rr-s2')",
            [r.invoice_id],
          )
        )?.code,
      ).toBe("23514");
      // still no access while the payment is pending
      expect(await db.q("select * from public.ready_research_file($1)", [item])).toHaveLength(0);

      const acc = await db.createStaff("accountant");
      await db.act(user(acc, "aal2"));
      await db.q("update public.payments set status = 'confirmed' where id = $1", [payment]);

      await db.act(user(s));
      const files = await db.q<{ file_name: string; scan_status: string }>(
        "select file_name, scan_status from public.ready_research_file($1)",
        [item],
      );
      expect(files).toEqual([{ file_name: "research.docx", scan_status: "clean" }]);
      expect(
        (await db.one<{ r: { kind: string } }>("select public.portal_buy_ready_research($1) as r", [item])).r,
      ).toEqual({ kind: "owned" });
      const mine = await db.q<{ price_paid: string }>("select price_paid from public.ready_research_purchases");
      expect(mine).toEqual([{ price_paid: "25000.00" }]);
      const notes = await db.q(
        "select 1 from public.notifications where recipient_id = $1 and type = 'ready_research.purchased'",
        [s],
      );
      expect(notes).toHaveLength(1);

      // the other student still has nothing, and cannot see the purchase
      await db.act(user(other));
      expect(await db.q("select * from public.ready_research_file($1)", [item])).toHaveLength(0);
      expect(await db.q("select id from public.ready_research_purchases")).toHaveLength(0);
      // students cannot write purchases themselves
      expect(
        (
          await db.tryQ(
            "insert into public.ready_research_purchases (office_id, ready_research_id, profile_id) values ($1, $2, $3)",
            [OFFICE, item, other],
          )
        )?.code,
      ).toBe("42501");
    }));

  it("unpublished items cannot be bought; invoices keep their shape", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const draft = await createItem(db, mgr);
      const s = await db.createUser();
      await db.act(user(s));
      expect((await db.tryQ("select public.portal_buy_ready_research($1)", [draft]))?.code).toBe("P0002");
      await db.act({ kind: "anon" });
      expect((await db.tryQ("select public.portal_buy_ready_research($1)", [draft]))?.code).toBe("42501");
    }));

  it("imported drafts may lack summary and price; publishing still requires file, summary and price", () =>
    withTx(async (db) => {
      const mgr = await db.createStaff("office_manager");
      const doc = await officeFile(db, mgr);
      await db.act(user(mgr, "aal2"));
      const { id } = await db.one<{ id: string }>(
        `insert into public.ready_research (title, document_id, autofill, created_by)
         values ('مسودة مستوردة', $1, '{"sources": {"title": "document"}}', $2) returning id`,
        [doc, mgr],
      );
      expect((await db.tryQ("update public.ready_research set is_published = true where id = $1", [id]))?.code).toBe(
        "23514",
      );
      await db.q("update public.ready_research set summary = 'ملخص كافٍ للنشر' where id = $1", [id]);
      expect((await db.tryQ("update public.ready_research set is_published = true where id = $1", [id]))?.code).toBe(
        "23514",
      );
      await db.q("update public.ready_research set price = 15000, is_published = true where id = $1", [id]);
      expect((await db.tryQ("update public.ready_research set summary = 'قصير' where id = $1", [id]))?.code).toBe(
        "23514",
      );
      expect((await db.tryQ("update public.ready_research set autofill = '[1]' where id = $1", [id]))?.code).toBe(
        "23514",
      );
    }));

  it("AI auto-fill reservations: catalogue staff only, recorded in the usage ledger", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      expect((await db.tryQ("select public.ready_research_ai_begin('claude', 'm')"))?.code).toBe("42501");
      const acc = await db.createStaff("accountant");
      await db.act(user(acc, "aal2"));
      expect((await db.tryQ("select public.ready_research_ai_begin('claude', 'm')"))?.code).toBe("42501");

      const mgr = await db.createStaff("office_manager");
      await db.act(user(mgr, "aal2"));
      expect((await db.tryQ("select public.ready_research_ai_begin('bad provider!', 'm')"))?.code).toBe("22023");
      const { id } = await db.one<{ id: string }>("select public.ready_research_ai_begin('claude', 'm') as id");
      expect(id).not.toBeNull();
      await db.act({ kind: "superuser" });
      const row = await db.one<{ tool: string; status: string; profile_id: string }>(
        "select tool, status, profile_id from public.ai_usage where id = $1",
        [id],
      );
      expect(row).toEqual({ tool: "ready_research_autofill", status: "pending", profile_id: mgr });
    }));
});
