import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

const csl = JSON.stringify({ id: "x", type: "article-journal", title: "Deep learning", DOI: "10.1038/nature14539" });

describe("saved references", () => {
  it("users cannot mark their own references as verified", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act(user(s));
      const { id } = await db.one<{ id: string }>(
        "insert into public.saved_references (csl_json, title, doi, verified) values ($1, 'Deep learning', '10.1038/nature14539', true) returning id",
        [csl],
      );
      expect(
        (await db.one<{ verified: boolean }>("select verified from public.saved_references where id = $1", [id]))
          .verified,
      ).toBe(false);
      await db.q("update public.saved_references set verified = true where id = $1", [id]);
      expect(
        (await db.one<{ verified: boolean }>("select verified from public.saved_references where id = $1", [id]))
          .verified,
      ).toBe(false);
      expect(
        (await db.tryQ("select public.save_verified_reference($1, $2, '10.1/x', 't', '{}')", [s, csl]))?.code,
      ).toBe("42501");
    }));

  it("the server (service role) saves verified references, upserting by DOI and checking project ownership", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const other = await db.createUser();
      await db.act(user(other));
      const { id: foreignProject } = await db.one<{ id: string }>(
        "insert into public.research_projects (title) values ('Not yours') returning id",
      );
      await db.act({ kind: "service_role" });
      const save =
        "select public.save_verified_reference($1, $2, '10.1038/NATURE14539', 'Deep learning', '{openalex,crossref}', $3) as id";
      const first = await db.one<{ id: string }>(save, [s, csl, null]);
      const again = await db.one<{ id: string }>(save, [s, csl, null]);
      expect(again.id).toBe(first.id);
      expect((await db.tryQ(save, [s, csl, foreignProject]))?.code).toBe("42501");
      await db.act(user(s));
      const rows = await db.q<{ verified: boolean; doi: string; source_providers: string[] }>(
        "select verified, doi, source_providers from public.saved_references",
      );
      expect(rows).toEqual([
        { verified: true, doi: "10.1038/nature14539", source_providers: ["openalex", "crossref"] },
      ]);
      await db.act(user(other));
      expect(await db.q("select 1 from public.saved_references")).toHaveLength(0);
    }));

  it("editing a verified reference's metadata drops the verified flag", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.act({ kind: "service_role" });
      const { id } = await db.one<{ id: string }>(
        "select public.save_verified_reference($1, $2, '10.1038/nature14539', 'Deep learning', '{crossref}') as id",
        [s, csl],
      );
      await db.act(user(s));
      await db.q("update public.saved_references set notes = 'chapter 2' where id = $1", [id]);
      expect(
        (await db.one<{ verified: boolean }>("select verified from public.saved_references where id = $1", [id]))
          .verified,
      ).toBe(true);
      await db.q(
        `update public.saved_references set csl_json = '{"id":"x","type":"book","title":"Invented"}' where id = $1`,
        [id],
      );
      expect(
        (await db.one<{ verified: boolean }>("select verified from public.saved_references where id = $1", [id]))
          .verified,
      ).toBe(false);
    }));
});

describe("search quota", () => {
  it("portal users get the free plan's daily allowance; staff are unlimited", () =>
    withTx(async (db) => {
      await db.q("update public.subscription_plans set search_requests_daily = 2 where code = 'free'");
      const s = await db.createUser();
      const staff = await db.createStaff("academic_specialist");
      await db.act(user(s));
      const r = async () =>
        (
          await db.one<{ record_search: { allowed: boolean; used: number; limit: number | null } }>(
            "select public.record_search('hash-00000001', '{openalex}')",
          )
        ).record_search;
      expect(await r()).toEqual({ allowed: true, used: 1, limit: 2 });
      expect(await r()).toEqual({ allowed: true, used: 2, limit: 2 });
      expect(await r()).toEqual({ allowed: false, used: 2, limit: 2 });
      expect((await db.one<{ search_quota: { used: number } }>("select public.search_quota()")).search_quota.used).toBe(
        2,
      );
      await db.act(user(staff));
      for (let i = 0; i < 4; i++) expect((await r()).allowed).toBe(true);
      expect((await r()).limit).toBeNull();
    }));

  it("an active subscription raises the limit; users cannot write the log directly", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      await db.q(
        `insert into public.subscriptions (profile_id, plan_id, current_period_end)
         select $1, id, now() + interval '30 days' from public.subscription_plans where code = 'researcher'`,
        [s],
      );
      await db.act(user(s));
      const res = await db.one<{ record_search: { limit: number } }>(
        "select public.record_search('hash-00000002', '{}')",
      );
      expect(res.record_search.limit).toBe(300);
      expect(
        (
          await db.tryQ(
            "insert into public.research_search_log (office_id, profile_id, query_hash) select office_id, id, 'x' from public.profiles where id = $1",
            [s],
          )
        )?.code,
      ).toBe("42501");
    }));
});

describe("research library visibility", () => {
  it("portal users see only public sources; staff with library.read see internal ones", () =>
    withTx(async (db) => {
      const s = await db.createUser();
      const emp = await db.createStaff("employee");
      await db.q(
        "insert into public.research_sources (title, visibility, doi) values ('Internal guide', 'internal', null), ('Public paper', 'public', '10.1000/pub.1')",
      );
      await db.act(user(s));
      expect((await db.q<{ title: string }>("select title from public.research_sources")).map((r) => r.title)).toEqual([
        "Public paper",
      ]);
      expect((await db.tryQ("insert into public.research_sources (title) values ('x y')"))?.code).toBe("42501");
      await db.act(user(emp));
      expect((await db.q("select title from public.research_sources")).length).toBe(2);
    }));
});
