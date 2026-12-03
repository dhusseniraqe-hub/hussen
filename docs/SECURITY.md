# Security

Threat model: student data (PII, academic work), office finances, and staff accounts are the assets. Primary threats: data leakage between students (IDOR), privilege escalation, account takeover of staff, payment fraud/double posting, malicious uploads, and secret exposure.

## Controls implemented (Phase 1)

| Control | Implementation | Verified by |
|---|---|---|
| Row Level Security | Enabled on all 36 `public` tables; deny-by-default; permission-based policies | `tests/db/*.test.ts` (real Postgres) |
| Server-side authorization | `requireStaff()` in admin layout; `session.can()` in pages; every Server Action re-checks | code review, E2E redirects |
| DB-level RBAC | `private.has_permission()`; role RPCs with rank checks; last super admin protected | `staff-rbac.test.ts` |
| Admin MFA (TOTP) | Supabase MFA; **enforced in the database**: staff permissions return false unless JWT `aal = aal2` (office setting, default ON) | `admin MFA enforced in the database` tests |
| IDOR protection | Ownership via `my_customer_ids()`; students cannot read `customers` at all | `student data isolation` tests |
| Privilege escalation | Signup metadata can only choose `student|researcher`; profile guard trigger | tests |
| Input validation | Zod schemas shared by client & server; DB CHECK constraints | `validation.test.ts` |
| SQL injection | Parameterised supabase-js/PostgREST; RPCs in SQL with typed args; PostgREST filter chars stripped from free-text search | `validation.test.ts` |
| XSS | React escaping; no `dangerouslySetInnerHTML`; **per-request nonce CSP** (Phase 7): `script-src 'self' 'nonce-…' 'strict-dynamic'` — no `'unsafe-inline'` scripts in production; `object-src 'none'`, `frame-ancestors 'none'` | `csp.test.ts`, E2E (fresh nonce per request, every inline script carries it, zero CSP violations) |
| CSRF | Server Actions' built-in Origin check; sign-out route requires same-origin `Origin` | E2E CSRF test |
| Open redirect | `safeRedirectPath()` for every `next` param | unit + E2E |
| Rate limiting | Login 5/min, register 3/10 min, reset 3/10 min, MFA 6/min, search 30/min, mutations 60/min, AI 10/min (+ Supabase Auth limits). **Shared across serverless instances** (Phase 7): counters in Postgres via `rate_limit_hit()` (service role only, UNLOGGED table); falls back to per-instance memory if the DB is unreachable — never to unlimited | `rate-limit.test.ts` (mocked RPC), DB test |
| Secrets | Zod-validated env; service role only in `server-only` modules + ESLint import ban; `.env*` git-ignored | lint |
| Audit logging | Triggers on 19 sensitive tables; `audit_logs` append-only (trigger + REVOKE) | `audit log` test |
| Payments integrity | Idempotency keys, unique provider refs, immutable ledger, no delete, over-payment guard | `payments.test.ts` |
| Private storage | `documents`, `avatars` buckets private; per-folder policies; MIME/size limits | `storage policies` test |
| Security headers | CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP; `x-powered-by` off | E2E |
| Deactivation | Inactive profiles lose all permissions instantly (DB) and are signed out | test |
| Signed download URLs | `/admin/documents/download/[versionId]`: RLS-checked read → scan-status gate → 60 s signed URL → audit `EXPORT` entry | E2E (anon), code review |
| Upload validation | Signed upload URL for a server-chosen path; finalize re-downloads and verifies magic bytes, OOXML part names, rejects VBA macros, size ≤ 50 MB, SHA-256; rejected objects deleted | `files-import.test.ts`, DB tests |
| Malware scanning | `MalwareScanner` adapter: ClamAV (clamd INSTREAM) or explicit "skipped" (never "clean"); infected files rejected; `pending/infected/error` block downloads; users cannot set scan status (DB guard) | unit (fake clamd), DB tests |
| Payment integrity (Phase 3) | Client-generated idempotency key per payment dialog; unique transfer reference per method; confirm/refund require `payments.confirm`; `PaymentProvider` interface + constant-time HMAC webhook verification | DB + unit tests |
| Portal write path | Students have no table write access to orders/payments/customers; every action is a definer RPC that requires `portal.access` and proves ownership; IDOR attempts return "not found" | `phase4-portal.test.ts` |
| Chat privacy | Realtime + RLS: internal notes never reach students; staff names exposed to students only via `order_participants()` | DB tests |
| Webhooks | `/api/payments/webhook/[provider]`: raw-body HMAC (constant time), size limit, inbox dedupe `(provider, event_id)`, invalid signatures recorded but never acted on | unit + E2E |
| Sandbox gateway | Enabled only with `PAYMENTS_MODE=test` + secret and never when `NODE_ENV=production`; payments flagged `provider=sandbox` | unit + E2E (404 in prod build) |
| Scholarly data integrity | Results only from provider responses (no synthesis); saved references re-verified by DOI server-side; `verified` settable only by the service role; titles/abstracts reduced to plain text; citations rendered as text, never HTML | unit (real fixtures) + live + DB |
| Outbound API hygiene | Fixed provider hosts (environment allowlist), timeouts, per-provider throttling, per-user + daily quotas, contact email from config only (never a user's) | unit + DB |
| AI consent (Phase 6) | Files leave the platform only after per-document consent (`ai_processing_consent`); only retrieved chunks are sent, never whole files; withdrawal deletes derived chunks in the DB; prompts/answers are not stored (ledger keeps counts and cost only) | DB tests |
| AI ledger & quotas | Reservation in a definer RPC with an advisory lock; `ai_finish` service-role only and single-use; per-user rate limit 10/min; monthly plan limit | `phase6-ai-subscriptions.test.ts` |
| AI integrity | System prompt forbids inventing references/data; user text wrapped as data (`<user_input>`, closing tags stripped); answers rendered as text; every DOI in an answer checked against sources + Crossref/OpenAlex and flagged if not found | unit |
| AI keys | `ANTHROPIC_API_KEY`/`VOYAGE_API_KEY` read only in `server-only` modules; test adapter refused when `NODE_ENV=production` | unit + lint |
| Subscription payments | Same ledger as orders (receipt/transfer, `payments.confirm`); activation happens in the DB trigger, never from the browser | DB tests |
| Spreadsheet injection | CSV/XLSX exports prefix cells starting with `= + - @` | unit |
| Scheduled jobs & health (Phase 7) | `/api/cron/[job]`: `Authorization: Bearer $CRON_SECRET`, compared as SHA-256 digests in constant time; disabled without a ≥16-char secret; only declared jobs. `/api/health` reveals DB reachability only | `ops.test.ts`, E2E, stack E2E |
| Personal data (Phase 7) | Profile → *download my data*: JSON of the requester's own records read with **their** client (RLS) and filtered by ownership; staff-only notes excluded; `my_customer_records()` exposes only the caller's customer row. Deletion requests recorded in `profiles.deletion_requested_at`, listed to admins; erasure is a manual, owner-approved step. Ledger rows survive account erasure (link cleared, amounts immutable) | stack E2E `07-privacy`, DB tests |
| Supply chain (Phase 7) | GitHub Actions CI on every PR; `npm audit --omit=dev --audit-level=high`; Dependabot (npm weekly, grouped; actions monthly) | CI |
| Import safety | Size/row limits, server re-parses on commit (preview never trusted), per-entity permission, single atomic insert | unit |

## Planned controls (by phase)

| Control | Phase | Plan |
|---|---|---|
| Real gateway adapters | 6–7 | ZainCash / Qi Card / Vee Pay adapters on the `PaymentProvider` interface once merchant credentials exist (owner approval) |
| GitHub secret scanning / push protection | 7 | Repository setting — enable in GitHub (not configurable from code) |
| Automated erasure | later | Today erasure is manual (owner approval). A definer RPC that anonymises the customer record could follow |
| `style-src` nonce | later | Inline styles are still allowed (Radix/next-themes set them); scripts are nonce-only |

## RBAC matrix

| Permission | super_admin | office_manager | accountant | academic_specialist | employee | student / researcher |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| dashboard.view | ✓ | ✓ | ✓ | ✓ | ✓ | |
| customers.read / write / archive | ✓ | ✓ | read | read | read | |
| orders.read_all | ✓ | ✓ | ✓ | ✓ | | |
| orders.read_assigned | ✓ | ✓ | | | ✓ | |
| orders.write / assign | ✓ | ✓ | | write | | |
| services.read / manage | ✓ | ✓ | read | read | read | |
| employees.read / manage | ✓ | ✓ | | | | |
| tasks.read_all / manage | ✓ | ✓ | | ✓ | | |
| finance.read / write, payments.confirm | ✓ | ✓ | ✓ | | | |
| expenses.read / write | ✓ | ✓ | ✓ | | | |
| documents.read / write | ✓ | ✓ | read | ✓ | ✓ | own only |
| documents.delete | ✓ | ✓ | | | | |
| library.read / manage | ✓ | ✓ | | ✓ | read | public sources |
| calendar.read / write | ✓ | ✓ | read | ✓ | ✓ | |
| reports.view / export | ✓ | ✓ | ✓ | | | |
| import.run | ✓ | ✓ | | | | |
| users.read / manage | ✓ | ✓ (lower ranks only) | | | | |
| roles.manage | ✓ | | | | | |
| settings.read / manage | ✓ | ✓ | | | | |
| audit.read | ✓ | ✓ | | | | |
| subscriptions.manage | ✓ | ✓ | | | | |
| portal.access, research.use, ai.use | | | | | | ✓ |

## Phase 7 review findings (fixed)

| Finding | Impact | Fix |
|---|---|---|
| Forms sent Zod-*transformed* values to server actions that parse again | Optional fields (dates, disabled selects) rejected → forms unusable for some inputs | `inputResolver` (raw values) everywhere + ESLint ban on the default resolver |
| Realtime channels joined with the anon key (sign-in happens server-side) | Students received no live chat/notifications | `subscribeAsUser()` sets the user's JWT before subscribing |
| `toLocaleString()` without locale | Hydration mismatch (#418) | `formatNumber(…, locale)` + ESLint rule |
| Full-text retrieval ANDed every word of a question | Chat-with-PDF answered from page 1 instead of the relevant page | OR of meaningful lexemes, ranked (`question_tsquery`) |
| 40 unindexed foreign keys | Seq scans on parent delete / RLS joins as data grows | Indexes + guard test |
| Quotations expired only when a student answered | Stale "sent" offers | `expire_quotations()` + daily cron |
| Payments guard rejected `ON DELETE SET NULL` | A student with any payment could not be deleted (erasure impossible) | Guard allows clearing the link once the profile is gone; ledger stays immutable |
| In-memory rate limiter | Limits not shared between Vercel instances | Postgres-backed store |

## Operational rules

- Never put `SUPABASE_SERVICE_ROLE_KEY` or any API key in `NEXT_PUBLIC_*` variables.
- Production Supabase: enable leaked-password protection, email confirmation, TOTP MFA, SMTP with SPF/DKIM, and restrict redirect URLs to the production domain.
- Set `CRON_SECRET` (≥ 32 random chars) in Vercel; never set `PAYMENTS_MODE=test`, `AI_PROVIDER=test` or `BAHITH_E2E_STACK` in production. Full runbook: [DEPLOYMENT.md](./DEPLOYMENT.md).
- Keep `security.admin_mfa_required = true` in production (the dev seed sets it to `false`).
- Bootstrap the first owner with `npm run bootstrap:admin -- <email>` from a trusted machine; rotate the service key if it is ever exposed.
- No destructive operations or production deploys without the owner's explicit approval.

## <a id="backup-restore"></a>Backup & restore

1. **Supabase PITR** (Pro plan+) for point-in-time recovery; daily automated backups otherwise.
2. **Logical backups** weekly: `pg_dump --format=custom --no-owner` of `public` + `storage.objects` metadata, encrypted (age/GPG) and stored off-site (separate cloud account), 90-day retention.
3. **Storage objects**: periodic sync of the `documents` bucket to an encrypted off-site bucket.
4. **Restore drill** quarterly into a staging project: `pg_restore` → run `npm run test:db`-equivalent smoke checks → verify row counts and RLS.
5. Migrations are forward-only; every migration is tested in CI against a fresh database before it is applied.

## Reporting

Security issues: contact the office owner privately; do not open public issues containing sensitive details.
