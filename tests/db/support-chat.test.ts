import { afterAll, describe, expect, it } from "vitest";
import { pool, user, withTx } from "./helpers";

afterAll(() => pool.end());

const send = "select public.support_send_message($1, $2) as r";
type Sent = { r: { id: string; conversation_id: string; created_at: string } };

describe("support chat", () => {
  it("a portal user opens one conversation; support staff of the office answer; others see nothing", () =>
    withTx(async (db) => {
      const agent = await db.createStaff("employee");
      const accountant = await db.createStaff("accountant");
      const student = await db.createUser({ meta: { full_name: "Noor Ali" } });
      const other = await db.createUser();

      await db.act(user(student));
      const first = (await db.one<Sent>(send, ["مرحبا، أحتاج مساعدة", null])).r;
      const second = (await db.one<Sent>(send, ["  سؤال ثانٍ  ", null])).r;
      expect(second.conversation_id).toBe(first.conversation_id); // one conversation per user
      const own = await db.q<{ body: string; from_staff: boolean; sender_name: string }>(
        "select body, from_staff, sender_name from public.support_messages order by created_at, body",
      );
      expect(own).toHaveLength(2);
      expect(own.every((m) => !m.from_staff && m.sender_name === "Noor Ali")).toBe(true);
      expect(own.map((m) => m.body)).toContain("سؤال ثانٍ"); // trimmed

      // staff with support.manage are notified once (no flood) and can reply
      await db.act({ kind: "superuser" });
      expect(
        await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'support.new'", [agent]),
      ).toHaveLength(1);
      expect(
        await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'support.new'", [accountant]),
      ).toHaveLength(0);

      // the single pending notification carries the latest message as preview
      const pending = await db.one<{ data: { conversation_id: string; name: string; preview: string } }>(
        "select data from public.notifications where recipient_id = $1 and type = 'support.new'",
        [agent],
      );
      expect(pending.data).toEqual({
        conversation_id: first.conversation_id,
        name: "Noor Ali",
        preview: "سؤال ثانٍ",
      });

      await db.act(user(agent, "aal2"));
      expect(await db.one<{ n: number }>("select public.support_unread_count() as n")).toEqual({ n: 1 });
      const inbox = await db.q<{ id: string; last_message_preview: string }>(
        "select id, last_message_preview from public.support_conversations",
      );
      expect(inbox).toEqual([{ id: first.conversation_id, last_message_preview: "سؤال ثانٍ" }]);
      await db.q("select public.support_mark_read($1)", [first.conversation_id]);
      expect(await db.one<{ n: number }>("select public.support_unread_count() as n")).toEqual({ n: 0 });
      // opening the conversation also clears its notification
      expect(
        await db.q("select 1 from public.notifications where type = 'support.new' and read_at is null"),
      ).toHaveLength(0);
      await db.one<Sent>(send, ["أهلًا بك، كيف نساعدك؟", first.conversation_id]);
      // a staff account cannot open a conversation of its own
      expect((await db.tryQ(send, ["x", null]))?.code).toBe("42501");

      // the student is told about the reply and sees it as from the team
      await db.act({ kind: "superuser" });
      expect(
        await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'support.reply'", [student]),
      ).toHaveLength(1);
      await db.act(user(student));
      expect(await db.one<{ n: number }>("select public.support_unread_count() as n")).toEqual({ n: 1 });
      await db.q("select public.support_mark_read($1)", [first.conversation_id]);
      expect(await db.one<{ n: number }>("select public.support_unread_count() as n")).toEqual({ n: 0 });
      // a later customer message notifies the team again (the earlier one was read)
      await db.one<Sent>(send, ["شكرًا", null]);
      await db.act({ kind: "superuser" });
      expect(
        await db.q("select 1 from public.notifications where recipient_id = $1 and type = 'support.new'", [agent]),
      ).toHaveLength(2);

      // staff without support.manage and other users see nothing and cannot post
      await db.act(user(accountant, "aal2"));
      expect(await db.q("select 1 from public.support_messages")).toHaveLength(0);
      expect((await db.tryQ(send, ["x", first.conversation_id]))?.code).toBe("42501");
      await db.act(user(other));
      expect(await db.q("select 1 from public.support_conversations")).toHaveLength(0);
      expect((await db.tryQ(send, ["x", first.conversation_id]))?.code).toBe("42501");
      // no direct writes
      expect(
        (
          await db.tryQ(
            "insert into public.support_messages (office_id, conversation_id, from_staff, body) select office_id, id, true, 'fake' from public.support_conversations",
          )
        )?.code,
      ).toBe("42501");
      await db.act({ kind: "anon" });
      expect((await db.tryQ("select 1 from public.support_messages"))?.code).toBe("42501");
      expect((await db.tryQ(send, ["x", null]))?.code).toBe("42501");
    }));

  it("staff resolve conversations; a new customer message reopens; empty and flooding messages are refused", () =>
    withTx(async (db) => {
      const agent = await db.createStaff("office_manager");
      const student = await db.createUser();
      await db.act(user(student));
      const { conversation_id: conv } = (await db.one<Sent>(send, ["hello", null])).r;
      expect((await db.tryQ(send, ["   ", null]))?.code).toBe("22023");
      expect((await db.tryQ("select public.support_set_status($1, 'closed')", [conv]))?.code).toBe("42501");

      await db.act(user(agent, "aal2"));
      await db.q("select public.support_set_status($1, 'closed')", [conv]);
      expect(await db.one("select status from public.support_conversations")).toEqual({ status: "closed" });

      await db.act(user(student));
      await db.one<Sent>(send, ["one more thing", null]);
      expect(await db.one("select status from public.support_conversations")).toEqual({ status: "open" });
      for (let i = 0; i < 18; i++) await db.one<Sent>(send, [`m${i}`, null]);
      expect((await db.tryQ(send, ["too many", null]))?.code).toBe("54000");
    }));

  it("staff need MFA (aal2) to read the inbox when MFA is required", () =>
    withTx(async (db) => {
      const agent = await db.createStaff("employee");
      const student = await db.createUser();
      await db.act(user(student));
      await db.one<Sent>(send, ["hello", null]);
      await db.setMfaRequired(true);
      await db.act(user(agent, "aal1"));
      expect(await db.q("select 1 from public.support_conversations")).toHaveLength(0);
    }));
});
