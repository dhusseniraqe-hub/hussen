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
| XSS | React escaping; no `dangerouslySetInnerHTML`; CSP (`object-src 'none'`, `frame-ancestors 'none'`) | E2E headers test |
| CSRF | Server Actions' built-in Origin check; sign-out route requires same-origin `Origin` | E2E CSRF test |
| Open redirect | `safeRedirectPath()` for every `next` param | unit + E2E |
| Rate limiting | Login 5/min, register 3/10 min, reset 3/10 min, search 30/min, mutations 60/min (+ Supabase Auth limits) | `rate-limit.test.ts` |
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
| Import safety | Size/row limits, server re-parses on commit (preview never trusted), per-entity permission, single atomic insert | unit |

## Planned controls (by phase)

| Control | Phase | Plan |
|---|---|---|
| Real gateway adapters | 6–7 | ZainCash / Qi Card / Vee Pay adapters on the `PaymentProvider` interface once merchant credentials exist (owner approval) |
| Distributed rate limit | 7 | Shared store (Upstash/Redis) via `setRateLimitStore()` |
| Nonce-based CSP | 7 | Remove `'unsafe-inline'` scripts |
| Data export / deletion | 7 | `profiles.deletion_requested_at` → admin workflow; export JSON of own data; payments/audit retained per legal basis (anonymised actor) |
| Dependency & secret scanning | 7 | Dependabot, `npm audit`, GitHub secret scanning |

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

## Operational rules

- Never put `SUPABASE_SERVICE_ROLE_KEY` or any API key in `NEXT_PUBLIC_*` variables.
- Production Supabase: enable leaked-password protection, email confirmation, TOTP MFA, SMTP with SPF/DKIM, and restrict redirect URLs to the production domain.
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
