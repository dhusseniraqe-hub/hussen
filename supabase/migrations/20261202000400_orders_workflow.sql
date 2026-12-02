-- =============================================================================
-- BAHITH | 0400 — Orders, items, status history, quotations, tasks, calendar
-- =============================================================================

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  office_id        uuid not null default private.current_office_id() references public.offices (id),
  order_number     text,
  customer_id      uuid not null references public.customers (id) on delete restrict,
  service_id       uuid references public.services (id) on delete set null,
  title            text not null check (char_length(title) between 2 and 300),
  details          text check (char_length(details) <= 20000),
  academic_level   public.academic_level,
  pages            int check (pages between 0 and 100000),
  language         text check (language in ('ar', 'en', 'ku', 'other')),
  order_date       date not null default ((now() at time zone 'Asia/Baghdad')::date),
  due_date         date,
  delivered_at     timestamptz,
  assigned_to      uuid references public.profiles (id) on delete set null,
  priority         public.order_priority not null default 'normal',
  status           public.order_status not null default 'new',
  progress         smallint not null default 0 check (progress between 0 and 100),
  price            numeric(14, 2) not null default 0 check (price >= 0),
  discount         numeric(14, 2) not null default 0 check (discount >= 0),
  deposit_required numeric(14, 2) not null default 0 check (deposit_required >= 0),
  amount_paid      numeric(14, 2) not null default 0 check (amount_paid >= 0),  -- derived from confirmed payments
  total            numeric(14, 2) generated always as (price - discount) stored,
  remaining        numeric(14, 2) generated always as (price - discount - amount_paid) stored,
  currency         char(3) not null default 'IQD',
  source           text not null default 'office' check (source in ('office', 'portal', 'import')),
  cancel_reason    text,
  archived_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (office_id, order_number),
  check (discount <= price),
  check (deposit_required <= price - discount),
  check (due_date is null or due_date >= order_date)
);
create index orders_office_status_idx on public.orders (office_id, status) where archived_at is null;
create index orders_customer_idx on public.orders (customer_id);
create index orders_assigned_idx on public.orders (assigned_to) where status not in ('completed', 'cancelled');
create index orders_due_idx on public.orders (office_id, due_date) where status not in ('completed', 'cancelled');
create index orders_service_idx on public.orders (service_id);
create index orders_title_trgm_idx on public.orders using gin (title extensions.gin_trgm_ops);

-- Allowed status transitions (single source of truth in DB; mirrored in src/lib/domain/order-status.ts)
create or replace function public.order_status_transition_allowed(p_from public.order_status, p_to public.order_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_from = p_to or (p_from, p_to) in (
    ('new', 'quotation'), ('new', 'awaiting_payment'), ('new', 'in_progress'), ('new', 'cancelled'),
    ('quotation', 'new'), ('quotation', 'awaiting_payment'), ('quotation', 'cancelled'),
    ('awaiting_payment', 'quotation'), ('awaiting_payment', 'in_progress'), ('awaiting_payment', 'cancelled'),
    ('in_progress', 'under_review'), ('in_progress', 'ready_for_delivery'), ('in_progress', 'cancelled'),
    ('under_review', 'in_progress'), ('under_review', 'revision'), ('under_review', 'ready_for_delivery'),
    ('revision', 'in_progress'), ('revision', 'under_review'),
    ('ready_for_delivery', 'revision'), ('ready_for_delivery', 'completed'),
    ('completed', 'revision')
  )
$$;

create or replace function private.orders_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.order_number is null then
    new.order_number := private.next_document_number(new.office_id, 'order', 'ORD');
  end if;
  new.created_by := coalesce(new.created_by, auth.uid());
  new.amount_paid := 0;  -- only payments may set this
  if new.status = 'completed' then new.progress := 100; end if;
  return new;
end;
$$;

create or replace function private.orders_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- amount_paid is derived; only the payments trigger may change it
  if new.amount_paid is distinct from old.amount_paid
     and coalesce(current_setting('bahith.sync_paid', true), '') <> 'on' then
    raise exception 'amount_paid is derived from payments' using errcode = '42501';
  end if;

  if new.office_id is distinct from old.office_id or new.order_number is distinct from old.order_number then
    raise exception 'order identity is immutable' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not public.order_status_transition_allowed(old.status, new.status) then
      raise exception 'invalid order status transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'completed' then
      new.progress := 100;
      new.delivered_at := coalesce(new.delivered_at, now());
    end if;
    if new.status = 'cancelled' and coalesce(btrim(new.cancel_reason), '') = '' then
      raise exception 'cancel_reason is required' using errcode = '23514';
    end if;
  end if;

  -- Staff who only see assigned orders may update workflow fields only.
  if auth.uid() is not null and not private.has_permission('orders.write')
     and coalesce(current_setting('bahith.sync_paid', true), '') <> 'on' then
    if (new.customer_id, new.service_id, new.title, new.price, new.discount, new.deposit_required,
        new.due_date, new.assigned_to, new.priority, new.order_date, new.archived_at)
       is distinct from
       (old.customer_id, old.service_id, old.title, old.price, old.discount, old.deposit_required,
        old.due_date, old.assigned_to, old.priority, old.order_date, old.archived_at) then
      raise exception 'only status, progress and details may be updated' using errcode = '42501';
    end if;
  end if;

  if new.assigned_to is distinct from old.assigned_to and auth.uid() is not null
     and not private.has_permission('orders.assign') then
    raise exception 'orders.assign permission required' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger orders_before_insert before insert on public.orders
for each row execute function private.orders_before_insert();
create trigger orders_before_update before update on public.orders
for each row execute function private.orders_before_update();
create trigger orders_set_updated_at before update on public.orders
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
create table public.order_status_history (
  id           bigint generated always as identity primary key,
  order_id     uuid not null references public.orders (id) on delete cascade,
  from_status  public.order_status,
  to_status    public.order_status not null,
  note         text,
  changed_by   uuid references public.profiles (id) on delete set null,
  changed_at   timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, changed_at);

create or replace function private.orders_log_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
    values (new.id, old.status, new.status,
            case when new.status = 'cancelled' then new.cancel_reason end, auth.uid());
  end if;
  return null;
end;
$$;

create trigger orders_log_status after insert or update of status on public.orders
for each row execute function private.orders_log_status();

-- ---------------------------------------------------------------------------
create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  description  text not null check (char_length(description) between 1 and 500),
  quantity     numeric(12, 2) not null default 1 check (quantity > 0),
  unit_price   numeric(14, 2) not null default 0 check (unit_price >= 0),
  line_total   numeric(14, 2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------------------------
create table public.quotations (
  id                uuid primary key default gen_random_uuid(),
  office_id         uuid not null default private.current_office_id() references public.offices (id),
  quotation_number  text,
  order_id          uuid not null references public.orders (id) on delete cascade,
  amount            numeric(14, 2) not null check (amount >= 0),
  deposit_amount    numeric(14, 2) not null default 0 check (deposit_amount >= 0),
  currency          char(3) not null default 'IQD',
  valid_until       date,
  notes             text,
  status            public.quotation_status not null default 'draft',
  sent_at           timestamptz,
  responded_at      timestamptz,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (office_id, quotation_number),
  check (deposit_amount <= amount)
);
create index quotations_order_idx on public.quotations (order_id);
-- at most one accepted quotation per order
create unique index quotations_one_accepted_idx on public.quotations (order_id) where status = 'accepted';

create or replace function private.quotations_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.quotation_number is null then
    new.quotation_number := private.next_document_number(new.office_id, 'quotation', 'QUO');
  end if;
  new.created_by := coalesce(new.created_by, auth.uid());
  return new;
end;
$$;

create trigger quotations_before_insert before insert on public.quotations
for each row execute function private.quotations_before_insert();
create trigger quotations_set_updated_at before update on public.quotations
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  office_id     uuid not null default private.current_office_id() references public.offices (id),
  order_id      uuid references public.orders (id) on delete cascade,
  title         text not null check (char_length(title) between 2 and 300),
  description   text,
  assigned_to   uuid references public.profiles (id) on delete set null,
  status        public.task_status not null default 'todo',
  priority      public.order_priority not null default 'normal',
  due_at        timestamptz,
  completed_at  timestamptz,
  rating        smallint check (rating between 1 and 5),  -- internal quality evaluation
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tasks_assigned_idx on public.tasks (assigned_to, status);
create index tasks_order_idx on public.tasks (order_id);
create index tasks_office_due_idx on public.tasks (office_id, due_at) where status not in ('done', 'cancelled');

create or replace function private.tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.completed_at := coalesce(new.completed_at, now());
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  -- assignees without tasks.manage may only move status
  if tg_op = 'UPDATE' and auth.uid() is not null and not private.has_permission('tasks.manage') then
    if (new.title, new.description, new.assigned_to, new.due_at, new.priority, new.order_id, new.rating)
       is distinct from
       (old.title, old.description, old.assigned_to, old.due_at, old.priority, old.order_id, old.rating) then
      raise exception 'only task status may be updated' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger tasks_before_write before insert or update on public.tasks
for each row execute function private.tasks_before_write();
create trigger tasks_set_updated_at before update on public.tasks
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
create table public.calendar_events (
  id           uuid primary key default gen_random_uuid(),
  office_id    uuid not null default private.current_office_id() references public.offices (id),
  title        text not null check (char_length(title) between 2 and 300),
  description  text,
  type         public.calendar_event_type not null default 'other',
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  all_day      boolean not null default false,
  customer_id  uuid references public.customers (id) on delete set null,
  order_id     uuid references public.orders (id) on delete cascade,
  assigned_to  uuid references public.profiles (id) on delete set null,
  remind_at    timestamptz,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index calendar_events_range_idx on public.calendar_events (office_id, starts_at);

create trigger calendar_events_set_updated_at before update on public.calendar_events
for each row execute function private.set_updated_at();
