# Deployment runbook (Vercel + Supabase)

> **Every production step marked 🔒 needs the owner's explicit approval** (`CLAUDE.md`).
> Nothing in this repository deploys automatically: CI only tests.

## 0. Before you start

- `main` is green in CI (lint, types, format, unit, database, build, public E2E, full-stack E2E, `npm audit`).
- You have the owner's go-ahead for this release, written down.
- Region: users are in Iraq. Use **Frankfurt** for both services: Supabase `eu-central-1` and Vercel `fra1` (already set in `vercel.json`).

## 1. Supabase project 🔒

1. Create a project in `eu-central-1`. Pick the **Pro** plan if you want PITR backups (see [SECURITY › Backup](./SECURITY.md#backup-restore)).
2. Link it and apply the migrations from a trusted machine:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push            # forward-only migrations in supabase/migrations
   ```
   **Without the CLI:** open `supabase/schema-bundle.sql` on GitHub → *Copy raw file* → Supabase **SQL Editor** → paste → **Run** (new, empty project only; regenerate with `scripts/bundle-schema.sh`).
   Do **not** run `supabase/seed.sql` in production: it holds demo data and sets `security.admin_mfa_required = false`.
   Check the setting is `true` afterwards: `select value from public.settings where key = 'security.admin_mfa_required';`
3. **Auth** (Dashboard → Authentication):
   - Site URL: `https://<your-domain>`. Redirect URLs: `https://<your-domain>/**` only (remove localhost).
   - Email confirmations **on**; leaked-password protection **on**; minimum password length 10.
   - MFA: TOTP **enabled**.
   - SMTP: the office's own sender with SPF + DKIM + DMARC (the built-in mailer is rate-limited and for testing only).
   - Email templates: Arabic copy; confirmation and recovery links go to `/auth/confirm`.
4. **Storage**: the migrations create the private `documents` and `avatars` buckets with their policies. Check that both show as *private*.
5. **Realtime**: the migrations add `messages` and `notifications` to the `supabase_realtime` publication. Nothing to do.
6. Copy from Dashboard → Project Settings → API: the URL, the `anon` key and the `service_role` key. The service role key goes into Vercel **only** (step 2), never into chat, tickets or the repo.

## 2. Vercel project 🔒

1. Import the GitHub repository and use the framework preset **Next.js**. The build command is `npm run build`.
2. Environment variables (Production, plus Preview if you use a separate Supabase project for previews):

| Variable | Value | Exposure |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://<your-domain>` | public |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | `ar` | public |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key | public (RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key | **server only, "Sensitive"** |
| `CRON_SECRET` | 32+ random characters (`openssl rand -base64 32`) | server only |
| `RATE_LIMIT_STORE` | leave unset (= `database` when the service key exists) | server only |
| `AI_PROVIDER` / `ANTHROPIC_API_KEY` | `claude` + key, **only when the owner enables AI** | server only |
| `VOYAGE_API_KEY` | optional semantic embeddings | server only |
| `UNPAYWALL_EMAIL`, `SCHOLARLY_CONTACT_EMAIL`, `SEMANTIC_SCHOLAR_API_KEY`, `NCBI_API_KEY` | office values (never a user's email) | server only |
| `MALWARE_SCANNER=clamav`, `CLAMAV_HOST`, `CLAMAV_PORT` | when a clamd host exists | server only |

   **Never set** `PAYMENTS_MODE=test`, `AI_PROVIDER=test` or `BAHITH_E2E_STACK` in production. The test adapters refuse to run when `NODE_ENV=production` anyway.
   Real payment gateway keys come later, with owner approval and merchant contracts. Until then, payments are by transfer or receipt with an accountant's confirmation.
3. **Cron jobs** (`vercel.json`). Vercel calls them with `Authorization: Bearer $CRON_SECRET`, and they are disabled when the secret is missing or shorter than 16 characters:

| Path | Baghdad time | Effect |
|---|---|---|
| `/api/cron/expire-subscriptions` | 00:05 | ends subscriptions past their period |
| `/api/cron/expire-quotations` | 00:10 | marks sent quotations past `valid_until` as expired |
| `/api/cron/purge-rate-limits` | 00:15 | deletes expired rate-limit counters |

4. Domain: add the custom domain and keep HTTPS-only. HSTS is sent by the app.

## 3. First deploy 🔒

1. Deploy `main`.
2. `GET https://<your-domain>/api/health` should return `200 {"status":"ok","database":"ok"}`. Point an uptime monitor at it.
3. Create the owner account through the normal sign-up and confirm the email. Then, from a trusted machine with production env vars in `.env.local`:
   ```bash
   npm run bootstrap:admin -- owner@office.example
   ```
   Sign in, enrol TOTP when prompted, and remove `.env.local` from that machine.
4. Smoke test as the owner: dashboard, create a service, a customer and an order, then upload a document and download it.
   Then in a private window, as a test student: register, confirm, submit a request, chat, check that the profile → *download my data* JSON contains only that student.
5. Check headers: `curl -sI https://<your-domain> | grep -i -E "content-security|strict-transport"`. The CSP must contain a fresh `nonce-…` on every request.

## 4. After go-live

- **Backups:** PITR or daily backups, plus the weekly encrypted logical dump and a quarterly restore drill (see SECURITY.md).
- **Account deletion requests:** *Users & roles → Deletion requested* lists them. Processing is manual and needs owner approval. Delete the auth user from the Supabase dashboard; profile data cascades. Invoices and payments are kept for the legal accounting period, and the audit log keeps the actor id only.
- **Dependencies:** Dependabot opens weekly grouped PRs. Read `node_modules/next/dist/docs/` before merging a Next.js major.
- **Secrets rotation:** rotate `SUPABASE_SERVICE_ROLE_KEY` (Supabase → API → roll) and `CRON_SECRET` if ever exposed, then redeploy.
- **Logs:** Vercel function logs. The app logs `[rate-limit]` fallbacks, `[export]` failures and webhook rejections without personal data.

## 5. Rollback

- App: Vercel → Deployments → *Promote* the previous deployment (instant).
- Database: migrations are forward-only. Fix forward with a new migration. For data loss, restore with PITR into a new project and switch the env vars (🔒).

## Appendix: Netlify instead of Vercel

Vercel requires SMS verification, which is not available in some countries (Iraq included). Netlify works the same way for this app:

1. Netlify → **Import from Git** → GitHub → `hussen`. `netlify.toml` sets the build (`npm run build`, Node 22).
2. **Environment variables:** the same as in the Vercel table above, in *Site configuration → Environment variables*. Mark `SUPABASE_SERVICE_ROLE_KEY` as a secret.
3. **Scheduled jobs:** `vercel.json` crons do not run on Netlify. Run `supabase/cron.sql` once in the Supabase SQL Editor instead. It uses pg_cron inside the database, so no `CRON_SECRET` is needed.
4. Supabase Auth: set the Site URL and Redirect URLs to the Netlify address (`https://<name>.netlify.app`, then the custom domain).

