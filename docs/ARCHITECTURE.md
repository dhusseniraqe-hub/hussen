# Architecture

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser
    A[Admin Dashboard<br/>/admin/*]:::ui
    P[Student Portal<br/>/ , /portal/*]:::ui
  end
  subgraph Vercel["Next.js 16 (App Router, Node runtime)"]
    PX[proxy.ts<br/>session refresh + coarse redirects]
    RSC[Server Components<br/>requireStaff / requirePermission]
    SA[Server Actions<br/>Zod validation, rate limit]
    RH[Route Handlers<br/>auth callbacks, webhooks]
    INT[Integration adapters<br/>payments · AI · search · n8n]
  end
  subgraph Supabase
    AUTH[Auth (GoTrue)<br/>email+password, TOTP MFA]
    PG[(PostgreSQL 17<br/>RLS · triggers · pgvector)]
    ST[Storage<br/>private buckets]
    RT[Realtime]
  end
  A & P --> PX --> RSC & SA & RH
  RSC & SA -->|anon key + user JWT| PG
  RH -->|service role, after explicit checks| PG
  SA --> INT
  A & P -. realtime / MFA .-> AUTH & RT
  PG --- ST
  classDef ui fill:#0F172A,color:#fff
```

**Authorization is enforced three times** (defence in depth):

| Layer | Where | What it checks |
|---|---|---|
| 1. Proxy | `src/proxy.ts` → `lib/supabase/proxy.ts` | Signed in? (redirect to `/login`). Refreshes the session cookie. |
| 2. Server | `lib/auth/session.ts` (`requireStaff`, `session.can()`), every Server Action | Staff role, MFA satisfied, specific permission. |
| 3. Database | RLS policies + `private.has_permission()` + guard triggers | The real boundary. Even a bug in layers 1–2 cannot leak rows. |

Effective permissions are **computed by the database** (`public.my_permissions()`), which also applies the office MFA policy via the JWT `aal` claim. The UI therefore can never show more than RLS allows.

## 2. Repository layout

```
src/
  app/                    # Routes only (thin): layouts, pages, route handlers
    (auth)/               # login, register, forgot/reset password
    auth/                 # callback, confirm, continue, signout, mfa
    admin/                # Admin dashboard (requireStaff in layout)
    portal/               # Student/researcher portal (requireUser in layout)
  features/<module>/      # Business modules: actions.ts (server), queries.ts (server),
                          # components/ (client UI). One folder per bounded context.
  components/
    ui/                   # shadcn/ui primitives (Radix) — no business logic
    layout/ states/ forms/ brand/ pwa/
  lib/
    auth/                 # permissions catalogue, session helpers
    supabase/             # client (browser), server (RSC/actions), admin (service role), proxy
    i18n/                 # config, dictionaries, server/client accessors, formatters
    validation/           # Zod schemas shared by client forms and server actions
    domain/               # pure domain rules (order status machine…)
    security/             # rate limit, origin check, request helpers
    navigation/           # admin nav model (permissions + phase gating)
  config/                 # env validation (public vs server-only)
  types/database.ts       # generated DB types
supabase/
  migrations/             # ordered SQL migrations (schema, RLS, functions)
  seed.sql                # development data only
  tests/supabase-shim.sql # test-only emulation of Supabase roles/auth/storage
tests/
  unit/                   # Vitest (pure logic, catalogue ↔ SQL sync)
  db/                     # Vitest + real Postgres (RLS, isolation, payments)
  e2e/                    # Playwright
docs/                     # PRD, ARCHITECTURE, DATABASE, ROADMAP, SECURITY
```

### Module rules
- `app/` imports from `features/`, `components/`, `lib/` — never the reverse.
- `features/*/actions.ts` are `"use server"`; they **always** (1) re-check the session/permission, (2) validate input with Zod, (3) rate-limit mutations, (4) call Supabase with the user's JWT so RLS applies, (5) map DB errors to safe codes.
- `lib/supabase/admin.ts` (service role) is lint-restricted; only route handlers / scripts may import it, after their own authorization.
- External integrations live behind interfaces (`PaymentProvider`, `AIProvider`, `ScholarlySource`, `AutomationSink`) with an explicit **test mode** when keys are absent. Never claim production behaviour from a stub.

## 3. Key decisions

| Decision | Rationale |
|---|---|
| Next.js 16 App Router, Node runtime | Server Components + Server Actions keep secrets server-side; `proxy.ts` replaces `middleware.ts` in v16. |
| `cacheComponents: false` (for now) | Nearly every route is per-user (session, locale cookie, RLS). Re-evaluated in Phase 7: kept off — the nonce CSP makes every page dynamic anyway. |
| Cookie-based i18n (no URL prefix) | Arabic default + RTL, simple sharing of links; `getLocale()` = cookie → Accept-Language → `ar`. Typed dictionaries; Kurdish scaffold falls back to Arabic until translated. |
| Permissions in DB tables (`roles`, `permissions`, `role_permissions`, `user_roles`) | Admin-editable later, enforceable in RLS, mirrored in TS with a sync test. |
| `office_id` on every operational table | Multi-tenancy later = add office membership UI + switcher; policies already filter by `current_office_id()`. |
| Money as `numeric(14,2)` + `currency` | Exact arithmetic; IQD displayed without decimals. |
| Payments append-only + idempotency keys | Prevents double posting; corrections are status transitions, full history in `audit_logs`. |
| Self-hosted fonts (`@fontsource`) | No third-party font requests (privacy, CSP, offline PWA). |
| Native `<select>` for forms | Accessible, mobile-friendly, RTL-safe. |
| Nonce CSP in `proxy.ts` (Phase 7) | Per-request nonce + `strict-dynamic`; the root layout reads `x-nonce` so pages render dynamically (already true: per-user). |
| Rate-limit counters in Postgres (Phase 7) | One fewer vendor than Redis; atomic `insert … on conflict` in an UNLOGGED table; memory fallback. |
| Forms submit raw input (`inputResolver`) | Server actions are the single place where Zod transforms run. |

## 4. Request lifecycle (example: assign a role)

1. Admin clicks “Add role” → client calls `assignRoleAction({userId, role})`.
2. Action: `getSession()` → `can("users.manage")` → Zod → rate limit.
3. `supabase.rpc("assign_role")` with the user's JWT.
4. Postgres `assign_role` (SECURITY DEFINER) re-checks permission, rank (no escalation), office.
5. `audit_row_change` trigger records the insert into `audit_logs`.
6. Action returns `{ok}` → `revalidatePath` → toast.

## 5. Integration adapters (Phases 3–6)

```ts
interface PaymentProvider {
  id: "zaincash" | "qi_card" | "vee_pay" | "bank_transfer" | "manual";
  mode: "test" | "live";
  createCheckout(input): Promise<{ redirectUrl?: string; reference: string }>;
  verifyWebhook(rawBody: string, headers: Headers): Promise<VerifiedEvent | null>; // signature check
  fetchStatus(reference: string): Promise<"pending" | "confirmed" | "failed">;     // server-side truth
}
interface AIProvider { id: "claude" | string; complete(req): Promise<AIResult>; embed?(texts): Promise<number[][]> }
interface ScholarlySource { id: "openalex" | "crossref" | "semantic_scholar" | "unpaywall" | "pubmed"; search(q): Promise<Work[]> }
interface AutomationSink { emit(event: DomainEvent): Promise<void> } // signed webhooks to n8n
```

AI layer (`src/lib/ai`): `getAIProvider()` returns the Claude adapter (key present), the declared test adapter (`AI_PROVIDER=test`, never in production) or `null` (tools shown as disabled). Every call goes through `runMetered()`: `ai_begin` (quota reservation, user JWT) → provider → `ai_finish` (service role, tokens + cost). Grounded tools send sources as `search_result` blocks so the model returns native citations. RAG: `ingestDocument()` (consent → download → unpdf/mammoth → `chunkPages` → optional Voyage embeddings) → `match_document_chunks()`.

Payment confirmation flow: webhook → `payment_webhook_events` (unique `(provider,event_id)`) → signature verified → `fetchStatus()` from provider API → update `payments.status` with service role. A browser redirect never confirms a payment.

## 6. Automation (n8n)

Domain events (`order.created`, `order.due_soon`, `order.overdue`, `payment.due`, `order.completed`, `report.weekly`) will be emitted from DB triggers into an outbox table and delivered by a scheduled function as HMAC-signed webhooks to n8n. WhatsApp Business / email only via official APIs from n8n.

## 7. Environments

| Env | Database | Notes |
|---|---|---|
| Local | `supabase start` (Docker) or plain Postgres via `npm run test:db` | Seed data, MFA not enforced (seed setting). |
| CI | GitHub Actions (`.github/workflows/ci.yml`): Postgres 17 + pgvector service; `supabase start` for the stack job | lint/types/format/unit/audit, DB tests, build + public E2E, full-stack E2E. |
| Production | Supabase project + Vercel | Deploy only with owner approval. MFA enforced. |
