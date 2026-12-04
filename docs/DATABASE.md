# Database

PostgreSQL (Supabase) · 36 tables · 17 enums · RLS on **every** table in `public`.
Migrations: `supabase/migrations/*.sql` (ordered, idempotent per environment). Dev data: `supabase/seed.sql`.

## Conventions

- PKs are `uuid` (`gen_random_uuid()`); high-volume append-only logs use `bigint identity`.
- Every operational table has `office_id uuid not null default private.current_office_id()` → multi-tenancy ready.
- `created_at`, `updated_at` (trigger `private.set_updated_at`), `created_by` default `auth.uid()`.
- Money: `numeric(14,2)` + `currency char(3) default 'IQD'`. Derived amounts are **generated columns** (`total`, `remaining`, `balance`) or trigger-maintained (`amount_paid`).
- Soft delete via `archived_at` for business records; payments/audit logs are never deleted.
- Human numbers via `private.next_document_number(office, kind, prefix)` → `ORD-2026-000001`, `INV-…`, `PAY-…`, `QUO-…`, `CUS-…` (concurrency-safe upsert on `document_counters`).
- Internal helpers live in schema `private` (not exposed through the Data API).

## ERD

```mermaid
erDiagram
  offices ||--o{ profiles : has
  offices ||--o{ settings : configures
  auth_users ||--|| profiles : "1:1"
  profiles ||--o{ user_roles : granted
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  universities ||--o{ departments : ""
  universities ||--o{ customers : ""
  departments ||--o{ customers : ""
  profiles |o--o| customers : "portal link"
  profiles |o--o| employees : "staff link"
  customers ||--o{ orders : places
  services ||--o{ service_prices : priced
  services ||--o{ orders : "service type"
  profiles ||--o{ orders : "assigned_to"
  orders ||--o{ order_items : ""
  orders ||--o{ order_status_history : ""
  orders ||--o{ quotations : ""
  orders ||--o{ tasks : ""
  orders ||--o{ calendar_events : ""
  orders ||--o{ invoices : billed
  customers ||--o{ invoices : ""
  invoices ||--o{ payments : settles
  orders ||--o{ payments : ""
  payments ||--o{ payment_webhook_events : ""
  employees ||--o{ expenses : "salary"
  documents ||--o{ document_versions : versions
  document_versions ||--o{ document_chunks : "RAG chunks"
  orders ||--o{ documents : ""
  customers ||--o{ documents : ""
  orders ||--o{ messages : chat
  profiles ||--o{ messages : sends
  profiles ||--o{ notifications : receives
  research_sources }o--o| documents : "full text"
  profiles ||--o{ research_projects : owns
  research_projects ||--o{ saved_references : ""
  research_sources ||--o{ saved_references : ""
  subscription_plans ||--o{ subscriptions : ""
  profiles ||--o{ subscriptions : ""
  profiles ||--o{ ai_usage : ""
  documents ||--o{ ready_research : "file"
  ready_research ||--o{ ready_research_purchases : ""
  profiles ||--o{ ready_research_purchases : ""
  invoices ||--o| ready_research_purchases : ""
  offices ||--o{ audit_logs : ""
```

## Tables by module

| Module | Tables |
|---|---|
| Tenancy & config | `offices`, `settings`, `document_counters` |
| Identity & RBAC | `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles` |
| Reference | `universities`, `departments` |
| CRM & catalog | `customers`, `employees`, `services`, `service_prices` |
| Workflow | `orders`, `order_items`, `order_status_history`, `quotations`, `tasks`, `calendar_events` |
| Finance | `invoices`, `payments`, `payment_webhook_events`, `expenses` |
| Documents & RAG | `documents`, `document_versions`, `document_chunks` (`vector(1024)`, HNSW) |
| Research | `research_sources` (`visibility internal|public`), `research_projects`, `saved_references` (CSL-JSON) |
| Comms | `messages` (`is_internal` staff notes), `notifications` |
| Subscriptions & AI | `subscription_plans`, `subscriptions`, `ai_usage` |
| Ready-made research store | `ready_research` (catalogue; file = office document; `autofill` = where imported values came from), `ready_research_purchases` (permanent access) |
| Audit | `audit_logs` (append-only) |

## Business rules enforced in the database

| Rule | Mechanism |
|---|---|
| Valid order status transitions | `order_status_transition_allowed()` + `orders_before_update` trigger (`23514`) |
| Cancellation needs a reason | trigger |
| Status history with actor | `orders_log_status` trigger → `order_status_history` |
| Completed ⇒ progress 100 + `delivered_at` | trigger |
| Assigned employees change only status/progress/details | trigger (`42501`) |
| Reassignment needs `orders.assign` | trigger |
| `amount_paid` only from confirmed payments | `payments_sync_paid` trigger + guard on orders/invoices |
| No double payment | `unique (office_id, idempotency_key)`, `unique (provider, provider_reference)` |
| No over-payment | trigger compares confirmed sum with order/invoice total |
| Payments immutable, never deleted | `payments_before_write`, `payments_block_delete`, REVOKE DELETE |
| Payment status machine | `pending → confirmed|failed|cancelled`, `confirmed → refunded` |
| Invoice status derived from payments | `invoices_before_write` |
| One salary per employee per month | partial unique index |
| One accepted quotation per order | partial unique index |
| One live subscription per user | partial unique index |
| File type/size limits | `document_versions` CHECK + bucket `allowed_mime_types` / `file_size_limit` |
| Audit of sensitive tables | `audit_row_change` trigger on 19 tables, `audit_logs` append-only |
| No staff role from signup metadata | `handle_new_user` only accepts `student|researcher` |
| No privilege escalation | `assign_role`/`revoke_role`/`set_user_active` rank checks; last super admin protected |
| Users can't edit privileged profile columns | `guard_profile_update` trigger |
| Archiving customers needs `customers.archive`; customer number immutable | `customers_guard_update` |
| Only portal accounts (same office) can be linked to a customer | `customers_check_profile_link` |
| Orders/tasks can only be assigned to active staff of the office | `ensure_staff_assignee` |
| Status-change notes recorded in history | `change_order_status()` + `orders_log_status` |
| Only the server can mark a reference verified; editing CSL drops the flag | `saved_references_defaults` + service-role RPC |
| Daily search quota from the active plan (staff unlimited), counted atomically | `record_search()` |
| Portal actions only on the student's own orders (ownership via `my_customer_ids()`) | definer RPCs `portal_*` |
| Quotation acceptance sets price/deposit and status atomically; expired/answered quotations rejected | `portal_respond_quotation` |
| Portal payments ≤ remaining − pending; receipt numbers unique per method | `portal_submit_payment` + unique index |
| Students attach documents only to their own orders, always customer-visible | `documents_guard_portal` |
| Notifications: recipients may only change `read_at` | `notifications_guard` |
| One non-void invoice per order; invoice paid = confirmed payments on the invoice or its order | partial unique index + `recalc_invoice_paid` |
| Invoices with payments cannot be voided | `invoices_guard_void` |
| One salary expense per employee per month | partial unique index + `generate_salaries()` (definer, checks `expenses.write`) |
| Users can't self-certify malware scans or write outside their storage folder | `document_versions_guard` (scan result set only by the service role) |
| AI usage: quota reserved atomically per user (advisory lock), monthly by plan (Asia/Baghdad); users cannot write the ledger; finished once by the service role | `ai_begin()` / `ai_finish()` + REVOKE |
| AI processing state is server-only; chunks retrievable only with consent + `ready` + current version; withdrawing consent deletes chunks | `documents_guard_ai`, `documents_ai_consent_withdrawn`, `match_document_chunks()` |
| Paid subscription activates only when its invoice is paid by confirmed payments; one open subscription invoice per user; no plan switch while a payment is pending | `invoices_subscription_paid` → `activate_subscription()`, unique index, `portal_choose_plan()` |
| Ready-made research: published only with an uploaded file of the same office; bought through one open invoice per student and item; full payment grants permanent access; the file is returned only to buyers (or catalogue staff); purchases are never written by users | `ready_research_guard`, `invoices_one_open_ready_research_idx`, `invoices_ready_research_paid`, `ready_research_file()`, `portal_buy_ready_research()`, `portal_submit_ready_research_payment()` |
| Ready-made research import: drafts may lack summary/price; publishing requires file + summary + price; AI auto-fill calls are reserved by catalogue staff only and capped at 500 per office per month in the `ai_usage` ledger | `ready_research_publishable_check`, `ready_research_ai_begin()` (+ `ai_finish()` via service role) |
| Price quote = most specific active rule, min price, urgency multiplier, rounded to whole IQD | `quote_service_price()` |

## Authorization helpers (`private` schema)

| Function | Purpose |
|---|---|
| `current_office_id()` | Caller's office (from profile) or default office |
| `has_permission(code)` | Role→permission lookup, active profile, same office, **and** MFA (`aal2`) for staff permissions when `security.admin_mfa_required` |
| `has_role(code)`, `is_staff()`, `max_role_rank(uid)` | Role helpers |
| `my_customer_ids()` | Customers linked to the caller (portal ownership) |
| `aal_ok()` | MFA policy check |

Public RPCs: `change_order_status()`, `sync_order_price_from_items()`, `quote_service_price()` (also anon), `staff_workload()`, `assignable_staff()`, `my_permissions()`, `my_roles()`, `assign_role()`, `revoke_role()`, `set_user_active()`, `global_search()`, `dashboard_kpis()`, `dashboard_revenue_series()`, `orders_by_status()`. Read-model RPCs are `SECURITY INVOKER` so RLS applies.

## RLS summary

| Table | Staff | Student / researcher | anon |
|---|---|---|---|
| customers | `customers.read/write` | ✗ (no access) | ✗ |
| orders | `orders.read_all` or assigned + `orders.read_assigned` | own (via linked customer) | ✗ |
| quotations | `orders.read_all` | own, non-draft | ✗ |
| invoices / payments | `finance.read` | own (non-draft invoices) | ✗ |
| expenses | `expenses.read` | ✗ | ✗ |
| documents | `documents.read` | own uploads + `visibility='customer'` docs of own orders | ✗ |
| research_sources | `library.read` (all) | `visibility='public'` only | ✗ |
| messages | order access; internal notes staff-only | own orders, non-internal | ✗ |
| services / plans | all | active & public | active & public |
| audit_logs | `audit.read` | ✗ | ✗ |

Storage (`documents` bucket, private): `{office}/office/...` staff by permission; `{office}/portal/{uid}/...` owner only. `avatars`: `{uid}/...` owner only.

## Migrations

| File | Content |
|---|---|
| `0100_foundation` | extensions (pgcrypto, citext, pg_trgm, vector), `private` schema, enums, offices, counters |
| `0200_identity_rbac` | universities, departments, profiles, RBAC tables + reference data, settings, auth helpers, signup trigger, role RPCs |
| `0300_crm_catalog` | customers, employees, services, service_prices |
| `0400_orders_workflow` | orders + state machine, history, items, quotations, tasks, calendar |
| `0500_finance` | invoices, payments ledger, webhook inbox, expenses |
| `0600_documents_research` | documents, versions, chunks (pgvector), research tables |
| `0700_messaging_subscriptions_ai` | messages, notifications, plans (+defaults), subscriptions, ai_usage |
| `0800_audit` | audit_logs + triggers |
| `0900_rls` | grants, RLS enablement, all policies |
| `1000_storage_realtime_rpc` | buckets + storage policies, realtime publication, read-model RPCs |
| `20261209000100_ready_research` | `ready_research` (anon reads published items; `services.manage` writes) + guard; `ready_research_purchases` (read: buyer, catalogue or finance staff; no user writes); `invoices.ready_research_id` + shape check + one open invoice per student/item; `invoices_ready_research_paid` (purchase + `ready_research.purchased` notification); `portal_buy_ready_research`, `portal_submit_ready_research_payment`, `ready_research_file` |
| `20261210000100_ready_research_autofill` | `ready_research.summary`/`price` nullable on drafts; `ready_research_publishable_check`; `ready_research.autofill` (jsonb object); `ready_research_ai_begin` (staff `services.manage`, office monthly cap, `ai_usage` tool `ready_research_autofill`) |
| `20261208000100_phase7_hardening` | `question_tsquery` + `match_document_chunks` (OR-of-terms ranking); indexes on all 40 previously unindexed FKs; `expire_quotations()` (cron/service role or `orders.write`); shared rate limiter `private.rate_limits` (UNLOGGED) + `rate_limit_hit` / `purge_rate_limits` (service role only); `my_customer_records()` (personal data export); payments guard allows `ON DELETE SET NULL` of a deleted profile (account erasure) |
| `20261207000100_phase6_ai_subscriptions` | `private.effective_plan()` (live subscription or free), `ai_usage` ledger states + `ai_quota`/`ai_begin` (users) / `ai_finish` (service role) / `ai_usage_report`; `documents.ai_status` + guards (server-only state, consent withdrawal deletes chunks); `document_chunks.content_tsv`; `match_document_chunks` (vector or full-text); subscription invoices + `activate_subscription` on payment; `portal_choose_plan`, `portal_submit_subscription_payment`, `portal_cancel_subscription`, `admin_grant_subscription`, `expire_subscriptions` |
| `20261206000100_phase5_research` | `saved_references.verified/source_providers/office_id` + verification guard, `save_verified_reference` (service role only), `research_search_log` + `record_search`/`search_quota` (plan-based daily quota) |
| `20261205000100_phase4_portal` | `orders.estimated_price`; trusted-op flag for definer functions; notification helpers + triggers (status, messages, payments); portal document guard; `portal_submit_request`, `send_quotation`, `portal_respond_quotation`, `portal_request_revision`, `portal_submit_payment`, `mark_order_messages_read`, `mark_all_notifications_read`, `order_participants`; notifications read-only guard |
| `20261204000100_phase3_finance_documents` | invoice-from-order + one active invoice per order, invoice/order payment linkage, no voiding paid invoices, `generate_salaries`, document-version guard + `add_document_version`, `calendar_feed`, `report_finance`, `report_operations`, `customer_statement` |
| `20261203000100_phase2_operations` | customer archive/identity guards, portal-link check, staff-assignee check, `change_order_status`, `sync_order_price_from_items`, `quote_service_price`, `staff_workload`, `assignable_staff` |

### Workflow
```bash
npm run test:db           # throwaway Postgres: shim + migrations + seed + DB tests
npm run db:types          # regenerate src/types/database.ts
npx supabase start        # full local stack (Docker)
npx supabase db reset     # re-apply migrations + seed locally
npx supabase db push      # apply to a linked project — owner approval required
```

## Backup & restore
See [SECURITY.md › Backup](./SECURITY.md#backup-restore).
