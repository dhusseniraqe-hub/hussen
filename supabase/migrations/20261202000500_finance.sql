-- =============================================================================
-- BAHITH | 0500 — Invoices, payments (idempotent, append-only ledger), expenses
-- =============================================================================

create table public.invoices (
  id              uuid primary key default gen_random_uuid(),
  office_id       uuid not null default private.current_office_id() references public.offices (id),
  invoice_number  text,
  customer_id     uuid references public.customers (id) on delete restrict,
  profile_id      uuid references public.profiles (id) on delete set null,  -- subscription invoices
  order_id        uuid references public.orders (id) on delete restrict,
  issue_date      date not null default ((now() at time zone 'Asia/Baghdad')::date),
  due_date        date,
  subtotal        numeric(14, 2) not null check (subtotal >= 0),
  discount        numeric(14, 2) not null default 0 check (discount >= 0),
  total           numeric(14, 2) generated always as (subtotal - discount) stored,
  amount_paid     numeric(14, 2) not null default 0 check (amount_paid >= 0),
  balance         numeric(14, 2) generated always as (subtotal - discount - amount_paid) stored,
  currency        char(3) not null default 'IQD',
  status          public.invoice_status not null default 'draft',
  notes           text,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (office_id, invoice_number),
  check (discount <= subtotal),
  check (customer_id is not null or profile_id is not null),
  check (due_date is null or due_date >= issue_date)
);
create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_order_idx on public.invoices (order_id);
create index invoices_profile_idx on public.invoices (profile_id);
create index invoices_open_idx on public.invoices (office_id, due_date) where status in ('issued', 'partially_paid');

create or replace function private.invoices_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.invoice_number is null then
      new.invoice_number := private.next_document_number(new.office_id, 'invoice', 'INV');
    end if;
    new.created_by := coalesce(new.created_by, auth.uid());
    new.amount_paid := 0;
  else
    if new.amount_paid is distinct from old.amount_paid
       and coalesce(current_setting('bahith.sync_paid', true), '') <> 'on' then
      raise exception 'amount_paid is derived from payments' using errcode = '42501';
    end if;
    if new.invoice_number is distinct from old.invoice_number or new.office_id is distinct from old.office_id then
      raise exception 'invoice identity is immutable' using errcode = '42501';
    end if;
    if old.status = 'void' and new.status <> 'void' then
      raise exception 'void invoices cannot be reopened' using errcode = '23514';
    end if;
    if old.amount_paid > 0 and (new.subtotal, new.discount) is distinct from (old.subtotal, old.discount)
       and new.subtotal - new.discount < old.amount_paid then
      raise exception 'invoice total cannot drop below amount already paid' using errcode = '23514';
    end if;
  end if;

  -- derive payment status (draft & void are manual states)
  if new.status not in ('draft', 'void') then
    new.status := case
      when new.amount_paid <= 0 then 'issued'
      when new.amount_paid < new.subtotal - new.discount then 'partially_paid'
      else 'paid'
    end;
  end if;
  return new;
end;
$$;

create trigger invoices_before_write before insert or update on public.invoices
for each row execute function private.invoices_before_write();
create trigger invoices_set_updated_at before update on public.invoices
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Payments: append-only ledger.
--   * idempotency_key unique per office (prevents double submission)
--   * (provider, provider_reference) unique (prevents double webhook processing)
--   * amounts/links immutable; only status moves forward
--   * never deleted (corrections = status 'refunded'/'cancelled', history in audit_logs)
-- ---------------------------------------------------------------------------
create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  office_id           uuid not null default private.current_office_id() references public.offices (id),
  payment_number      text,
  invoice_id          uuid references public.invoices (id) on delete restrict,
  order_id            uuid references public.orders (id) on delete restrict,
  customer_id         uuid references public.customers (id) on delete restrict,
  payer_profile_id    uuid references public.profiles (id) on delete set null,
  amount              numeric(14, 2) not null check (amount > 0),
  currency            char(3) not null default 'IQD',
  method              public.payment_method not null,
  purpose             public.payment_purpose not null default 'other',
  status              public.payment_status not null default 'pending',
  provider            text,                  -- adapter id: zaincash | qi_card | vee_pay | manual ...
  provider_reference  text,                  -- gateway transaction id / bank transfer reference
  idempotency_key     text not null check (char_length(idempotency_key) between 8 and 200),
  receipt_document_id uuid,                  -- FK added in 0600 (documents)
  paid_at             timestamptz,
  confirmed_by        uuid references public.profiles (id) on delete set null,
  confirmed_at        timestamptz,
  notes               text,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (office_id, payment_number),
  unique (office_id, idempotency_key),
  check (invoice_id is not null or order_id is not null),
  check (customer_id is not null or payer_profile_id is not null)
);
create unique index payments_provider_ref_uniq on public.payments (provider, provider_reference)
  where provider_reference is not null;
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_order_idx on public.payments (order_id);
create index payments_customer_idx on public.payments (customer_id);
create index payments_office_paid_idx on public.payments (office_id, paid_at) where status = 'confirmed';

create or replace function public.payment_status_transition_allowed(p_from public.payment_status, p_to public.payment_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_from = p_to or (p_from, p_to) in (
    ('pending', 'confirmed'), ('pending', 'failed'), ('pending', 'cancelled'),
    ('confirmed', 'refunded')
  )
$$;

create or replace function private.payments_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv_order uuid;
begin
  if tg_op = 'INSERT' then
    if new.payment_number is null then
      new.payment_number := private.next_document_number(new.office_id, 'payment', 'PAY');
    end if;
    new.created_by := coalesce(new.created_by, auth.uid());

    if new.invoice_id is not null then
      select order_id into v_inv_order from public.invoices where id = new.invoice_id;
      if new.order_id is null then
        new.order_id := v_inv_order;
      elsif v_inv_order is not null and v_inv_order <> new.order_id then
        raise exception 'invoice and order mismatch' using errcode = '23514';
      end if;
    end if;

    if new.status = 'confirmed' then
      if auth.uid() is not null and not private.has_permission('payments.confirm') then
        raise exception 'payments.confirm permission required' using errcode = '42501';
      end if;
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
      new.paid_at := coalesce(new.paid_at, now());
    elsif new.status not in ('pending') then
      raise exception 'new payments must be pending or confirmed' using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE
  if (new.office_id, new.payment_number, new.invoice_id, new.order_id, new.customer_id, new.payer_profile_id,
      new.amount, new.currency, new.method, new.purpose, new.provider, new.provider_reference,
      new.idempotency_key, new.created_by, new.created_at)
     is distinct from
     (old.office_id, old.payment_number, old.invoice_id, old.order_id, old.customer_id, old.payer_profile_id,
      old.amount, old.currency, old.method, old.purpose, old.provider, old.provider_reference,
      old.idempotency_key, old.created_by, old.created_at) then
    -- provider_reference may be attached once (pending -> gateway reference)
    if not (old.provider_reference is null and new.provider_reference is not null
            and (new.office_id, new.payment_number, new.invoice_id, new.order_id, new.customer_id,
                 new.payer_profile_id, new.amount, new.currency, new.method, new.purpose, new.provider,
                 new.idempotency_key, new.created_by, new.created_at)
                is not distinct from
                (old.office_id, old.payment_number, old.invoice_id, old.order_id, old.customer_id,
                 old.payer_profile_id, old.amount, old.currency, old.method, old.purpose, old.provider,
                 old.idempotency_key, old.created_by, old.created_at)) then
      raise exception 'payment records are immutable; only status may change' using errcode = '42501';
    end if;
  end if;

  if new.status is distinct from old.status then
    if not public.payment_status_transition_allowed(old.status, new.status) then
      raise exception 'invalid payment status transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status in ('confirmed', 'refunded') and auth.uid() is not null
       and not private.has_permission('payments.confirm') then
      raise exception 'payments.confirm permission required' using errcode = '42501';
    end if;
    if new.status = 'confirmed' then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
      new.paid_at := coalesce(new.paid_at, now());
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.payments_block_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'payments cannot be deleted; refund or cancel instead' using errcode = '42501';
end;
$$;

-- Recalculate derived paid amounts and reject over-payment.
create or replace function private.payments_sync_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric(14, 2);
  v_total numeric(14, 2);
begin
  perform set_config('bahith.sync_paid', 'on', true);

  if new.order_id is not null then
    select coalesce(sum(amount), 0) into v_paid
      from public.payments where order_id = new.order_id and status = 'confirmed';
    select total into v_total from public.orders where id = new.order_id for update;
    if v_paid > v_total then
      raise exception 'payment exceeds order total (paid %, total %)', v_paid, v_total using errcode = '23514';
    end if;
    update public.orders set amount_paid = v_paid where id = new.order_id;
  end if;

  if new.invoice_id is not null then
    select coalesce(sum(amount), 0) into v_paid
      from public.payments where invoice_id = new.invoice_id and status = 'confirmed';
    select total into v_total from public.invoices where id = new.invoice_id for update;
    if v_paid > v_total then
      raise exception 'payment exceeds invoice total (paid %, total %)', v_paid, v_total using errcode = '23514';
    end if;
    update public.invoices set amount_paid = v_paid where id = new.invoice_id;
  end if;

  perform set_config('bahith.sync_paid', 'off', true);
  return null;
end;
$$;

create trigger payments_before_write before insert or update on public.payments
for each row execute function private.payments_before_write();
create trigger payments_block_delete before delete on public.payments
for each row execute function private.payments_block_delete();
create trigger payments_sync_paid after insert or update of status on public.payments
for each row execute function private.payments_sync_paid();
create trigger payments_set_updated_at before update on public.payments
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Webhook inbox: one row per provider event (dedupe + forensic trail). Service role only.
-- ---------------------------------------------------------------------------
create table public.payment_webhook_events (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null,
  event_id         text not null,
  signature_valid  boolean not null,
  payload          jsonb not null,
  payment_id       uuid references public.payments (id) on delete set null,
  received_at      timestamptz not null default now(),
  processed_at     timestamptz,
  error            text,
  unique (provider, event_id)
);

-- ---------------------------------------------------------------------------
create table public.expenses (
  id              uuid primary key default gen_random_uuid(),
  office_id       uuid not null default private.current_office_id() references public.offices (id),
  category        text not null check (category in ('salary', 'rent', 'utilities', 'supplies', 'software', 'marketing', 'printing', 'transport', 'taxes', 'other')),
  description     text not null check (char_length(description) between 2 and 500),
  amount          numeric(14, 2) not null check (amount > 0),
  currency        char(3) not null default 'IQD',
  expense_date    date not null default ((now() at time zone 'Asia/Baghdad')::date),
  paid_to         text,
  employee_id     uuid references public.employees (id) on delete restrict,
  salary_period   date,  -- first day of month for salary rows
  payment_method  public.payment_method,
  receipt_document_id uuid,  -- FK added in 0600
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (category <> 'salary' or (employee_id is not null and salary_period is not null))
);
-- one salary row per employee per month
create unique index expenses_salary_once_idx on public.expenses (employee_id, salary_period) where category = 'salary';
create index expenses_office_date_idx on public.expenses (office_id, expense_date);

create trigger expenses_set_updated_at before update on public.expenses
for each row execute function private.set_updated_at();
