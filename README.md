# BAHITH | بحث

منصة سحابية لإدارة مكتب الخدمات الطلابية والأكاديمية وخدمات البحث العلمي — لوحة إدارة خاصة + بوابة طلاب، على قاعدة بيانات واحدة محمية بـ RLS.

**Status:** Phases 1–5 of 7 complete (foundation, schema + RLS, auth, RBAC, MFA, admin shell; customers, orders, services & pricing, employees, tasks; invoices, payments, expenses, documents, calendar, reports, data import; student portal with requests, quotations, tracking, realtime chat, receipt payments, notifications; academic search, verified references, CSL citations). See [docs/ROADMAP.md](docs/ROADMAP.md).

| | |
|---|---|
| Stack | Next.js 16 (App Router) · TypeScript strict · Tailwind v4 · shadcn/ui (Radix) · Supabase (Postgres, Auth, Storage, Realtime) · pgvector · Zod · React Hook Form · Recharts · Vitest · Playwright |
| Locales | العربية (default, RTL) · English (LTR) · کوردی scaffolded |
| Docs | [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Database & ERD](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [Roadmap](docs/ROADMAP.md) |

## Quick start (local)

Requirements: Node ≥ 20.9, Docker (for the Supabase CLI stack).

```bash
npm install
```

```bash
npx supabase start
```

Copy the printed API URL, anon key and service-role key into `.env.local` (template: `.env.example`):

```bash
cp .env.example .env.local
```

```bash
npx supabase db reset
```

```bash
npm run dev
```

Open http://localhost:3000, register an account, then make it the owner:

```bash
npm run bootstrap:admin -- you@example.com
```

Sign in again → `/admin`. In development the seed disables mandatory MFA; turn it on in **Admin → Settings** (it is on by default in production).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run lint` | ESLint (0 warnings allowed) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Starts a throwaway Postgres 16 + pgvector, applies shim + migrations + seed, runs RLS/isolation/payment tests. Needs local Postgres binaries, or set `DATABASE_URL_TEST` to an **empty** database. |
| `npm run test:e2e` | Playwright against a production build (public pages, i18n, route protection, headers, forms) |
| `npm run build` | Production build |
| `npm run check` | lint + typecheck + unit + db + build |
| `npm run test:live` | Live tests against the real scholarly APIs (network required) |
| `npm run db:types` | Regenerate `src/types/database.ts` from the migrations |
| `npm run bootstrap:admin -- <email>` | Grant Super Admin to an existing user (service role, trusted machine only) |

## What works (Phases 1–6)

- Registration (student / researcher), email confirmation, login, logout, password reset.
- TOTP MFA enrollment & verification; staff data access requires AAL2 **at the database level**.
- RBAC with 7 roles × 39 permissions, enforced in proxy, server and RLS.
- Admin shell: collapsible sidebar, mobile drawer, Ctrl/⌘+K command palette with live global search, theme & language switch.
- Admin pages: Dashboard (live KPIs & charts from the DB), Users & Roles (grant/revoke/deactivate), Settings, Audit Log, Profile.
- **Customers:** search/filter/paginate, create/edit, archive/restore, internal notes, link to a portal account, order history.
- **Services & pricing:** catalog CRUD, per-level pricing rules with validity windows, live price calculator.
- **Orders:** filters, create/edit with customer search + price-from-rules, status machine with notes/cancel reasons, progress, assignment, line items, history, tasks.
- **Tasks:** mine/all, create, status by assignee, internal 1–5 rating. **Employees:** records + workload/productivity.
- **Finance:** invoices from orders (printable / PDF), payment & deposit ledger with duplicate protection, confirm/refund, receipts, expenses and monthly salary generation.
- **Documents:** direct-to-storage uploads with server-side type/macro checks, SHA-256, malware-scanner adapter, versions, tags, signed 60-second downloads (audited).
- **Calendar** (events + order deadlines + task due dates), **Reports** (finance, operations, customer statement; Excel/CSV/print), **Data import** (customers, orders, sources from XLSX/CSV with preview and dedupe).
- **Student portal:** service catalog + smart price estimate, request form, quotations (accept/decline), order tracking stepper, file upload/download, realtime chat, transfer-receipt payments, revision requests, invoices, notifications, help center.
- **Notifications** (bell + page, live via Realtime) for both staff and students; **sandbox payment gateway** in development (`PAYMENTS_MODE=test`).
- **Academic search:** OpenAlex, Crossref, Semantic Scholar, PubMed (+ Unpaywall OA links) with filters, dedupe, caching, quotas; **verified saved references**; APA 7 / MLA / Harvard / Chicago / IEEE / Vancouver; BibTeX / RIS / CSV export; research workspace; office research library.
- **AI tools** (Claude via server-side adapter; declared test mode without a key): summarize, research questions, gap explorer, translation, proofreading, keywords, literature-review organizer, methodology, outline, reference checker; **chat with your PDF/DOCX** with page citations after explicit consent; DOI checks on every answer; per-plan monthly quotas and cost ledger.
- **Subscriptions:** plans page, subscription invoices paid by transfer/receipt, automatic activation on confirmation, admin plan management, grants and AI usage report.
- Public landing with live service catalog & plans.
- Modules from later phases appear in the sidebar **disabled with their phase badge** — no fake buttons.

## Not yet verified here

The automated suite runs against real PostgreSQL (RLS, triggers, payments, Phase 2 business rules) and a
production build, but the app has not yet run against a live Supabase stack (Auth + PostgREST): the
sign-in → MFA → admin journey and the Phase 2 screens' server actions are verified only through the
database tests, type checks and visual previews. Run `npx supabase start` locally and click through
once before going live. No live Claude call has been made here (no API key); set `ANTHROPIC_API_KEY` server-side to enable AI tools. Document uploads also need the Storage API, and malware scanning needs a real clamd (`MALWARE_SCANNER=clamav`).

## Deployment

Vercel + Supabase. Set the env vars from `.env.example` in Vercel (service role key as a **server** variable), add the production URL to Supabase Auth redirect URLs, run `npx supabase db push`. **Production deploys require the owner's approval.**
