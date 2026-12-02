-- =============================================================================
-- BAHITH | 0700 — Order chat, notifications, subscription plans, AI usage
-- =============================================================================

create table public.messages (
  id                      uuid primary key default gen_random_uuid(),
  office_id               uuid not null default private.current_office_id() references public.offices (id),
  order_id                uuid not null references public.orders (id) on delete cascade,
  sender_id               uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body                    text not null check (char_length(btrim(body)) between 1 and 5000),
  attachment_document_id  uuid references public.documents (id) on delete set null,
  is_internal             boolean not null default false,  -- staff-only note, hidden from the student
  read_at                 timestamptz,
  created_at              timestamptz not null default now()
);
create index messages_order_idx on public.messages (order_id, created_at);

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  office_id     uuid not null default private.current_office_id() references public.offices (id),
  recipient_id  uuid not null references public.profiles (id) on delete cascade,
  type          text not null check (type ~ '^[a-z_.]{3,60}$'),
  title         text not null,
  body          text,
  link          text check (link is null or link ~ '^/'),  -- in-app relative links only
  data          jsonb not null default '{}',
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

-- ---------------------------------------------------------------------------
create table public.subscription_plans (
  id                      uuid primary key default gen_random_uuid(),
  office_id               uuid not null default private.current_office_id() references public.offices (id),
  code                    text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  name_ar                 text not null,
  name_en                 text not null,
  description_ar          text,
  description_en          text,
  price_monthly           numeric(14, 2) not null default 0 check (price_monthly >= 0),
  price_yearly            numeric(14, 2) not null default 0 check (price_yearly >= 0),
  currency                char(3) not null default 'IQD',
  ai_requests_monthly     int not null default 0 check (ai_requests_monthly >= 0),
  search_requests_daily   int not null default 0 check (search_requests_daily >= 0),
  storage_mb              int not null default 0 check (storage_mb >= 0),
  max_projects            int not null default 1 check (max_projects >= 0),
  features                jsonb not null default '[]',
  is_active               boolean not null default true,
  sort_order              int not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (office_id, code)
);

create trigger subscription_plans_set_updated_at before update on public.subscription_plans
for each row execute function private.set_updated_at();

-- Default plans (product configuration; editable by admins). Not demo data.
insert into public.subscription_plans
  (office_id, code, name_ar, name_en, price_monthly, price_yearly, ai_requests_monthly, search_requests_daily, storage_mb, max_projects, sort_order)
values
  ('00000000-0000-4000-8000-000000000001', 'free',       'مجاني', 'Free',       0,     0,      20,  30,  100,  1,  1),
  ('00000000-0000-4000-8000-000000000001', 'researcher', 'باحث',  'Researcher', 15000, 150000, 300, 300, 2048, 10, 2),
  ('00000000-0000-4000-8000-000000000001', 'pro',        'احترافي', 'Pro',      35000, 350000, 1500, 2000, 10240, 50, 3);

create table public.subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  office_id             uuid not null default private.current_office_id() references public.offices (id),
  profile_id            uuid not null references public.profiles (id) on delete cascade,
  plan_id               uuid not null references public.subscription_plans (id) on delete restrict,
  status                public.subscription_status not null default 'active',
  billing_period        text not null default 'monthly' check (billing_period in ('monthly', 'yearly')),
  current_period_start  timestamptz not null default now(),
  current_period_end    timestamptz not null,
  cancel_at_period_end  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (current_period_end > current_period_start)
);
create unique index subscriptions_one_live_idx on public.subscriptions (profile_id)
  where status in ('trialing', 'active', 'past_due');

create trigger subscriptions_set_updated_at before update on public.subscriptions
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- AI usage ledger. Written only by the server (service role) after each provider call.
-- ---------------------------------------------------------------------------
create table public.ai_usage (
  id             bigint generated always as identity primary key,
  office_id      uuid not null references public.offices (id),
  profile_id     uuid not null references public.profiles (id) on delete cascade,
  tool           text not null,
  provider       text not null,
  model          text not null,
  input_tokens   int not null default 0 check (input_tokens >= 0),
  output_tokens  int not null default 0 check (output_tokens >= 0),
  cost_usd       numeric(12, 6) not null default 0,
  status         text not null default 'ok' check (status in ('ok', 'error', 'blocked')),
  request_id     text,
  created_at     timestamptz not null default now()
);
create index ai_usage_profile_month_idx on public.ai_usage (profile_id, created_at);
