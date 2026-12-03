import { randomUUID } from "node:crypto";
import pg from "pg";

/**
 * Database test harness.
 * Each test runs inside a transaction that is always rolled back, and switches
 * between Postgres roles exactly like PostgREST does on Supabase:
 *   SET LOCAL ROLE authenticated + request.jwt.claims = {"sub": "<uuid>", "aal": "..."}
 */
const url = process.env.DATABASE_URL_TEST;
if (!url) {
  throw new Error("DATABASE_URL_TEST is not set. Run `npm run test:db`.");
}

export const pool = new pg.Pool({ connectionString: url, max: 4 });

export type Actor =
  | { kind: "superuser" }
  | { kind: "anon" }
  | { kind: "service_role" }
  | { kind: "user"; id: string; aal?: "aal1" | "aal2" };

export class Db {
  private sp = 0;
  constructor(private readonly client: pg.PoolClient) {}

  async as(actor: Actor): Promise<this> {
    await this.client.query("reset role");
    await this.client.query("select set_config('request.jwt.claims', '', true)");
    if (actor.kind === "anon") {
      await this.client.query("set local role anon");
      await this.client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: "anon" })]);
    } else if (actor.kind === "service_role") {
      await this.client.query("set local role service_role");
    } else if (actor.kind === "user") {
      await this.client.query("set local role authenticated");
      await this.client.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: actor.id, role: "authenticated", aal: actor.aal ?? "aal1" }),
      ]);
    }
    return this;
  }

  async q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    const res = await this.client.query<T>(sql, params);
    return res.rows;
  }

  async one<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    const rows = await this.q<T>(sql, params);
    if (rows.length !== 1) throw new Error(`expected 1 row, got ${rows.length}: ${sql}`);
    return rows[0];
  }

  /** Runs sql inside a savepoint and returns the Postgres error (or null if it succeeded). */
  async tryQ(sql: string, params: unknown[] = []): Promise<(Error & { code?: string }) | null> {
    const name = `sp_${++this.sp}`;
    await this.client.query(`savepoint ${name}`);
    try {
      await this.client.query(sql, params);
      await this.client.query(`release savepoint ${name}`);
      return null;
    } catch (err) {
      await this.client.query(`rollback to savepoint ${name}`);
      return err as Error & { code?: string };
    }
  }

  // ---------------------------------------------------------------- fixtures
  // All fixture helpers run as the superuser and restore the previous actor.

  async createUser(opts: { email?: string; meta?: Record<string, unknown> } = {}): Promise<string> {
    const id = randomUUID();
    await this.su(() =>
      this.q(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
        id,
        opts.email ?? `${id.slice(0, 8)}@test.local`,
        JSON.stringify(opts.meta ?? {}),
      ]),
    );
    return id;
  }

  async createStaff(role: string): Promise<string> {
    const id = await this.createUser({ meta: { full_name: `Staff ${role}` } });
    await this.su(async () => {
      await this.q(
        `insert into public.user_roles (user_id, role_id, office_id)
         select $1, r.id, p.office_id from public.roles r, public.profiles p where r.code = $2 and p.id = $1`,
        [id, role],
      );
      await this.q(
        `delete from public.user_roles ur using public.roles r
                    where ur.role_id = r.id and ur.user_id = $1 and r.code in ('student','researcher')`,
        [id],
      );
      await this.q(`update public.profiles set account_type = 'staff' where id = $1`, [id]);
    });
    return id;
  }

  async createCustomer(profileId: string | null = null, name = "Test Customer"): Promise<string> {
    const row = await this.su(() =>
      this.one<{ id: string }>(`insert into public.customers (full_name, profile_id) values ($1, $2) returning id`, [
        name,
        profileId,
      ]),
    );
    return row.id;
  }

  async createOrder(customerId: string, opts: { price?: number; assignedTo?: string | null } = {}): Promise<string> {
    const row = await this.su(() =>
      this.one<{ id: string }>(
        `insert into public.orders (customer_id, title, price, assigned_to) values ($1, 'Thesis chapter', $2, $3) returning id`,
        [customerId, opts.price ?? 100000, opts.assignedTo ?? null],
      ),
    );
    return row.id;
  }

  async setMfaRequired(required: boolean) {
    await this.su(() =>
      this.q(`update public.settings set value = $1::jsonb where key = 'security.admin_mfa_required'`, [
        JSON.stringify(required),
      ]),
    );
  }

  private current: Actor = { kind: "superuser" };

  async act(actor: Actor) {
    this.current = actor;
    return this.as(actor);
  }

  private async su<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.current;
    await this.as({ kind: "superuser" });
    try {
      return await fn();
    } finally {
      await this.as(prev);
    }
  }
}

export async function withTx(fn: (db: Db) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await fn(new Db(client));
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
  }
}

export const user = (id: string, aal: "aal1" | "aal2" = "aal1"): Actor => ({ kind: "user", id, aal });
