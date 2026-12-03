import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { Database } from "@/types/database";

/** Values exported by playwright.stack.config.ts (local Supabase only). */
export const STACK = {
  api: process.env.STACK_API_URL!,
  anon: process.env.STACK_ANON_KEY!,
  service: process.env.STACK_SERVICE_ROLE_KEY!,
  mailpit: process.env.STACK_MAILPIT_URL!,
};

export const PASSWORD = "Bahith-e2e-2026";

/** Service-role client for test setup ONLY (creating staff, reading results). */
export function admin(): SupabaseClient<Database> {
  return createClient<Database>(STACK.api, STACK.service, { auth: { persistSession: false } });
}

/** A client acting as a given user through PostgREST (RLS applies). */
export async function asUser(email: string, password = PASSWORD): Promise<SupabaseClient<Database>> {
  const c = createClient<Database>(STACK.api, STACK.anon, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

export const uniqueEmail = (tag: string) => `${tag}-${randomUUID().slice(0, 8)}@e2e.bahith.test`;

/** Confirmed account created through the Auth admin API (the DB trigger creates the profile). */
export async function createAccount(tag: string, fullName: string, accountType: "student" | "researcher" = "student") {
  const email = uniqueEmail(tag);
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, account_type: accountType },
  });
  if (error) throw error;
  return { id: data.user.id, email };
}

/** Staff account: confirmed user + role assignment (setup shortcut, like `npm run bootstrap:admin`). */
export async function createStaff(role: string, fullName: string) {
  const acc = await createAccount(role.replace(/_/g, "-"), fullName);
  const db = admin();
  const { data: profile } = await db.from("profiles").select("office_id").eq("id", acc.id).single();
  const { data: r } = await db.from("roles").select("id").eq("code", role).single();
  const { error } = await db
    .from("user_roles")
    .insert({ user_id: acc.id, role_id: r!.id, office_id: profile!.office_id });
  if (error) throw error;
  await db.from("profiles").update({ account_type: "staff" }).eq("id", acc.id);
  return acc;
}

// ---------------------------------------------------------------------------
// Mailpit (local SMTP sink started by `supabase start`)
// ---------------------------------------------------------------------------
type MailSummary = { ID: string; Subject: string };

export async function latestEmailTo(
  address: string,
  timeoutMs = 20_000,
): Promise<{ subject: string; text: string; html: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${STACK.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
    const body = (await res.json()) as { messages?: MailSummary[] };
    const first = body.messages?.[0];
    if (first) {
      const msg = (await (await fetch(`${STACK.mailpit}/api/v1/message/${first.ID}`)).json()) as {
        Subject: string;
        Text: string;
        HTML: string;
      };
      return { subject: msg.Subject, text: msg.Text, html: msg.HTML };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${address}`);
}

export function firstLink(mail: { text: string; html: string }): string {
  const m = /https?:\/\/[^\s"'<>)]+/.exec(mail.text) ?? /href="([^"]+)"/.exec(mail.html);
  if (!m) throw new Error("no link in email");
  return (m[1] ?? m[0]).replace(/&amp;/g, "&");
}

// ---------------------------------------------------------------------------
// TOTP (RFC 6238, SHA-1, 30 s, 6 digits) for the real MFA enrolment flow
// ---------------------------------------------------------------------------
function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of input.replace(/=+$/, "").toUpperCase().replace(/\s/g, "")) {
    const v = alphabet.indexOf(ch);
    if (v < 0) throw new Error("bad base32");
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totp(secret: string, now = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const h = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const code = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
/** Signs in through the real form. By default waits until the app has left /login. */
export async function login(page: Page, email: string, password = PASSWORD, { expectFailure = false } = {}) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByLabel("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
  if (!expectFailure) await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Staff sign-in including TOTP enrolment (first time) or verification. Returns the TOTP secret. */
export async function staffLogin(page: Page, email: string, secret?: string): Promise<string> {
  await login(page, email);
  await expect(page).toHaveURL(/\/auth\/mfa/);
  let s = secret;
  if (!s) {
    const code = page.locator("code").first();
    await expect(code).toBeVisible();
    s = (await code.innerText()).trim();
  }
  // avoid submitting a code that expires mid-request
  if (Date.now() % 30_000 > 26_000) await page.waitForTimeout(4_500);
  await page.getByLabel("رمز التحقق").fill(totp(s));
  await page.getByRole("button", { name: "تحقق" }).click();
  await expect(page).toHaveURL(/\/admin/);
  return s;
}

// Sign in once per user and reuse the session: the app rate-limits logins (5/min per IP).
const sessions = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();

export async function pageAs(browser: Browser, email: string): Promise<Page> {
  const saved = sessions.get(email);
  const ctx = await browser.newContext(saved ? { storageState: saved } : {});
  const page = await ctx.newPage();
  if (!saved) {
    await login(page, email);
    sessions.set(email, await ctx.storageState());
  }
  return page;
}
