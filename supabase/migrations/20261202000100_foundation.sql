-- =============================================================================
-- BAHITH | 0100 — Foundation: extensions, schemas, enums, shared utilities
-- =============================================================================
-- Conventions
--   * Every operational table carries office_id (multi-tenancy ready).
--   * Money: numeric(14,2) + currency char(3) default 'IQD'.
--   * Internal helpers live in schema "private" (not exposed through the Data API).
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists vector with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.academic_level as enum (
  'diploma', 'bachelor', 'higher_diploma', 'master', 'phd', 'other'
);

create type public.order_status as enum (
  'new', 'quotation', 'awaiting_payment', 'in_progress', 'under_review',
  'revision', 'ready_for_delivery', 'completed', 'cancelled'
);

create type public.order_priority as enum ('low', 'normal', 'high', 'urgent');

create type public.quotation_status as enum ('draft', 'sent', 'accepted', 'rejected', 'expired');

create type public.task_status as enum ('todo', 'in_progress', 'blocked', 'done', 'cancelled');

create type public.invoice_status as enum ('draft', 'issued', 'partially_paid', 'paid', 'void');

create type public.payment_status as enum ('pending', 'confirmed', 'failed', 'cancelled', 'refunded');

create type public.payment_method as enum (
  'cash', 'manual', 'bank_transfer', 'zaincash', 'qi_card', 'vee_pay'
);

create type public.payment_purpose as enum ('deposit', 'installment', 'final', 'subscription', 'other');

create type public.document_category as enum (
  'assignment', 'research', 'thesis', 'presentation', 'reference',
  'receipt', 'deliverable', 'contract', 'other'
);

create type public.document_visibility as enum ('internal', 'customer');

create type public.scan_status as enum ('pending', 'clean', 'infected', 'error', 'skipped');

create type public.source_visibility as enum ('internal', 'public');

create type public.source_type as enum (
  'article', 'book', 'chapter', 'thesis', 'conference', 'report', 'website', 'dataset', 'other'
);

create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'cancelled', 'expired');

create type public.account_type as enum ('staff', 'student', 'researcher');

create type public.calendar_event_type as enum ('consultation', 'deadline', 'meeting', 'reminder', 'other');

-- ---------------------------------------------------------------------------
-- Offices (tenants). Phase 1 runs single-office; schema is multi-office ready.
-- ---------------------------------------------------------------------------
create table public.offices (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 200),
  slug        text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  currency    char(3) not null default 'IQD',
  timezone    text not null default 'Asia/Baghdad',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The default office must exist in every environment (it is not demo data).
insert into public.offices (id, name, slug)
values ('00000000-0000-4000-8000-000000000001', 'BAHITH', 'main');

-- ---------------------------------------------------------------------------
-- Shared trigger: updated_at
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger offices_set_updated_at
before update on public.offices
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Human-readable document numbers (ORD-2026-000001), gap-free per office/kind/year.
-- Concurrency-safe: single upsert row lock per counter.
-- ---------------------------------------------------------------------------
create table public.document_counters (
  office_id  uuid not null references public.offices (id) on delete cascade,
  kind       text not null,
  year       int  not null,
  last_value bigint not null default 0,
  primary key (office_id, kind, year)
);

create or replace function private.next_document_number(p_office_id uuid, p_kind text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int := extract(year from (now() at time zone 'Asia/Baghdad'))::int;
  v_next bigint;
begin
  insert into public.document_counters as c (office_id, kind, year, last_value)
  values (p_office_id, p_kind, v_year, 1)
  on conflict (office_id, kind, year)
  do update set last_value = c.last_value + 1
  returning c.last_value into v_next;

  return p_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 6, '0');
end;
$$;

revoke all on function private.next_document_number(uuid, text, text) from public;
