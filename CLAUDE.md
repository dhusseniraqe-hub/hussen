# CLAUDE.md — working agreement for AI agents on BAHITH

@AGENTS.md

Read `docs/ARCHITECTURE.md`, `docs/DATABASE.md` and `docs/SECURITY.md` before changing code. `docs/ROADMAP.md` says which phase is active — do not start the next phase without the owner's go-ahead.

## Non-negotiables
- **Security lives in the database.** Every new table: `office_id`, RLS enabled, explicit policies using `(select private.has_permission('…'))`, audit trigger if sensitive. Add DB tests in `tests/db/` proving isolation.
- **Server Actions** must: re-check `getSession()`/`session.can()`, validate with a Zod schema from `src/lib/validation`, rate-limit mutations, use the user-scoped client (`@/lib/supabase/server`), and return `ActionResult`.
- Never import `@/lib/supabase/admin` (service role) outside route handlers/scripts, and only after explicit authorization.
- No fake buttons or mock data in the UI. Unimplemented modules stay disabled with a phase badge (`phase` in `src/lib/navigation/admin-nav.ts`).
- Integrations without keys get an adapter with an explicit test mode; never claim they work in production.
- Never invent references, DOIs or research results.
- No destructive commands, data deletion or production deploys without the owner's approval.

## Conventions
- Next.js 16: `src/proxy.ts` (not middleware), async `params`/`searchParams`/`cookies()`. Check `node_modules/next/dist/docs/` when unsure.
- UI text only through dictionaries (`src/lib/i18n/dictionaries/ar.ts` is the source; `en.ts` must match — enforced by tests). Use logical CSS properties (`ms-`, `pe-`, `start-`, `end-`) for RTL.
- Money via `formatMoney()` (IQD, no decimals); dates via `formatDate()` (Asia/Baghdad).
- Permissions: add to SQL migration **and** `src/lib/auth/permissions.ts` (sync test fails otherwise).
- Order status rules: SQL `order_status_transition_allowed` **and** `src/lib/domain/order-status.ts`.
- After schema changes: new migration file (never edit applied ones), `npm run db:types`, update `docs/DATABASE.md`.

## Scholarly data
- Never synthesise bibliographic data. Adapters parse provider responses only; add parser tests against real captured fixtures in `tests/fixtures/scholarly/`.
- `npm run test:live` hits the real APIs. In sandboxes whose egress goes through an HTTPS proxy, Node's fetch needs `NODE_USE_ENV_PROXY=1`.

## Definition of done (every phase)
```bash
npm run lint && npm run typecheck && npm test && npm run test:db && npm run build && npm run test:e2e
npx supabase start && npm run test:stack   # full stack (Docker); CI runs it on every PR
```
Then update `docs/ROADMAP.md` and any affected docs.
