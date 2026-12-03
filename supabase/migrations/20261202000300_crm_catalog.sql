-- =============================================================================
-- BAHITH | 0300 — Customers, employees, services & pricing
-- =============================================================================

create table public.customers (
  id               uuid primary key default gen_random_uuid(),
  office_id        uuid not null default private.current_office_id() references public.offices (id),
  customer_number  text,
  profile_id       uuid references public.profiles (id) on delete set null, -- linked portal account
  full_name        text not null check (char_length(full_name) between 2 and 200),
  phone            text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  whatsapp         text check (whatsapp is null or whatsapp ~ '^\+?[0-9 ]{7,20}$'),
  email            extensions.citext,
  university_id    uuid references public.universities (id) on delete set null,
  department_id    uuid references public.departments (id) on delete set null,
  specialization   text check (char_length(specialization) <= 200),
  academic_level   public.academic_level,
  study_year       smallint check (study_year between 1 and 10),
  city             text,
  source           text not null default 'office' check (source in ('office', 'portal', 'whatsapp', 'referral', 'social', 'import', 'other')),
  internal_notes   text check (char_length(internal_notes) <= 10000), -- staff only (students have no access to this table)
  archived_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (office_id, customer_number),
  unique (office_id, profile_id)
);
create index customers_office_active_idx on public.customers (office_id) where archived_at is null;
create index customers_phone_idx on public.customers (office_id, phone);
create index customers_name_trgm_idx on public.customers using gin (full_name extensions.gin_trgm_ops);
create index customers_university_idx on public.customers (university_id);
create index customers_department_idx on public.customers (department_id);
create index customers_profile_idx on public.customers (profile_id);

create or replace function private.customers_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.customer_number is null then
    new.customer_number := private.next_document_number(new.office_id, 'customer', 'CUS');
  end if;
  new.created_by := coalesce(new.created_by, auth.uid());
  return new;
end;
$$;

create trigger customers_before_insert before insert on public.customers
for each row execute function private.customers_before_insert();
create trigger customers_set_updated_at before update on public.customers
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
create table public.employees (
  id           uuid primary key default gen_random_uuid(),
  office_id    uuid not null default private.current_office_id() references public.offices (id),
  profile_id   uuid unique references public.profiles (id) on delete set null,
  full_name    text not null check (char_length(full_name) between 2 and 200),
  job_title    text,
  phone        text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  email        extensions.citext,
  hire_date    date,
  base_salary  numeric(14, 2) check (base_salary >= 0),
  currency     char(3) not null default 'IQD',
  is_active    boolean not null default true,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index employees_office_idx on public.employees (office_id) where is_active;

create trigger employees_set_updated_at before update on public.employees
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
create table public.services (
  id              uuid primary key default gen_random_uuid(),
  office_id       uuid not null default private.current_office_id() references public.offices (id),
  slug            text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  category        text not null default 'general',
  name_ar         text not null check (char_length(name_ar) between 2 and 200),
  name_en         text,
  description_ar  text,
  description_en  text,
  pricing_unit    text not null default 'fixed' check (pricing_unit in ('fixed', 'per_page', 'per_word', 'per_hour')),
  base_price      numeric(14, 2) not null default 0 check (base_price >= 0),
  currency        char(3) not null default 'IQD',
  estimated_days  smallint check (estimated_days between 0 and 365),
  is_public       boolean not null default true,   -- visible in student portal catalog
  is_active       boolean not null default true,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (office_id, slug)
);
create index services_public_idx on public.services (office_id, sort_order) where is_public and is_active;

create trigger services_set_updated_at before update on public.services
for each row execute function private.set_updated_at();

-- Price rules: base unit price by academic level, with an urgency multiplier.
create table public.service_prices (
  id                  uuid primary key default gen_random_uuid(),
  service_id          uuid not null references public.services (id) on delete cascade,
  academic_level      public.academic_level,          -- null = any level
  unit_price          numeric(14, 2) not null check (unit_price >= 0),
  min_price           numeric(14, 2) not null default 0 check (min_price >= 0),
  urgent_multiplier   numeric(5, 2) not null default 1.5 check (urgent_multiplier >= 1),
  valid_from          date not null default current_date,
  valid_to            date,
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from)
);
create index service_prices_service_idx on public.service_prices (service_id) where is_active;

create trigger service_prices_set_updated_at before update on public.service_prices
for each row execute function private.set_updated_at();
