-- =============================================================================
-- BAHITH | 0200 — Identity, roles, permissions, settings, authorization helpers
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Reference: universities & departments (needed by profiles/customers)
-- office_id NULL = shared/global reference row.
-- ---------------------------------------------------------------------------
create table public.universities (
  id          uuid primary key default gen_random_uuid(),
  office_id   uuid references public.offices (id) on delete cascade,
  name_ar     text not null check (char_length(name_ar) between 2 and 200),
  name_en     text check (char_length(name_en) <= 200),
  city        text,
  country     char(2) not null default 'IQ',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index universities_name_ar_uniq on public.universities (coalesce(office_id, '00000000-0000-0000-0000-000000000000'::uuid), name_ar);

create table public.departments (
  id             uuid primary key default gen_random_uuid(),
  university_id  uuid not null references public.universities (id) on delete cascade,
  college        text,
  name_ar        text not null check (char_length(name_ar) between 2 and 200),
  name_en        text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (university_id, name_ar)
);
create index departments_university_idx on public.departments (university_id);

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  office_id       uuid not null references public.offices (id),
  account_type    public.account_type not null default 'student',
  full_name       text not null default '' check (char_length(full_name) <= 200),
  email           extensions.citext,
  phone           text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  locale          text not null default 'ar' check (locale in ('ar', 'en', 'ku')),
  avatar_path     text,
  university_id   uuid references public.universities (id) on delete set null,
  department_id   uuid references public.departments (id) on delete set null,
  academic_level  public.academic_level,
  is_active       boolean not null default true,
  last_seen_at    timestamptz,
  deletion_requested_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index profiles_office_idx on public.profiles (office_id);
create index profiles_email_idx on public.profiles (email);

-- ---------------------------------------------------------------------------
-- RBAC
-- ---------------------------------------------------------------------------
create table public.roles (
  id          smallint primary key,
  code        text not null unique check (code ~ '^[a-z_]{3,40}$'),
  name_ar     text not null,
  name_en     text not null,
  is_staff    boolean not null,
  rank        smallint not null,          -- higher = more privileged; used to stop privilege escalation
  is_system   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.permissions (
  code         text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module       text not null,
  description  text not null
);

create table public.role_permissions (
  role_id          smallint not null references public.roles (id) on delete cascade,
  permission_code  text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);

create table public.user_roles (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role_id     smallint not null references public.roles (id) on delete restrict,
  office_id   uuid not null references public.offices (id) on delete cascade,
  granted_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (user_id, role_id, office_id)
);
create index user_roles_user_idx on public.user_roles (user_id);
create index user_roles_office_idx on public.user_roles (office_id);

-- ---------------------------------------------------------------------------
-- Settings (key/value per office)
-- ---------------------------------------------------------------------------
create table public.settings (
  office_id   uuid not null references public.offices (id) on delete cascade,
  key         text not null check (key ~ '^[a-z0-9_.]{3,100}$'),
  value       jsonb not null,
  is_public   boolean not null default false,  -- readable by portal users (e.g. office.name)
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (office_id, key)
);

-- ---------------------------------------------------------------------------
-- Reference data required in every environment
-- ---------------------------------------------------------------------------
insert into public.roles (id, code, name_ar, name_en, is_staff, rank) values
  (1, 'super_admin',         'مدير النظام',      'Super Admin',         true,  100),
  (2, 'office_manager',      'مدير المكتب',      'Office Manager',      true,  80),
  (3, 'accountant',          'محاسب',            'Accountant',          true,  50),
  (4, 'academic_specialist', 'أخصائي أكاديمي',   'Academic Specialist', true,  50),
  (5, 'employee',            'موظف',             'Employee',            true,  40),
  (6, 'researcher',          'باحث',             'Researcher',          false, 10),
  (7, 'student',             'طالب',             'Student',             false, 10);

insert into public.permissions (code, module, description) values
  ('dashboard.view',      'dashboard',  'View admin dashboard'),
  ('customers.read',      'customers',  'Read customers'),
  ('customers.write',     'customers',  'Create/update customers'),
  ('customers.archive',   'customers',  'Archive customers'),
  ('orders.read_all',     'orders',     'Read all orders'),
  ('orders.read_assigned','orders',     'Read orders assigned to self'),
  ('orders.write',        'orders',     'Create/update orders'),
  ('orders.assign',       'orders',     'Assign orders to staff'),
  ('services.read',       'services',   'Read services catalog (admin view)'),
  ('services.manage',     'services',   'Manage services and prices'),
  ('employees.read',      'employees',  'Read employees'),
  ('employees.manage',    'employees',  'Manage employees'),
  ('tasks.read_all',      'tasks',      'Read all tasks'),
  ('tasks.manage',        'tasks',      'Create/assign tasks'),
  ('finance.read',        'finance',    'Read invoices and payments'),
  ('finance.write',       'finance',    'Create invoices and record payments'),
  ('payments.confirm',    'finance',    'Confirm/refund payments'),
  ('expenses.read',       'finance',    'Read expenses'),
  ('expenses.write',      'finance',    'Record expenses'),
  ('documents.read',      'documents',  'Read office documents'),
  ('documents.write',     'documents',  'Upload/version documents'),
  ('documents.delete',    'documents',  'Archive/delete documents'),
  ('library.read',        'library',    'Read internal research library'),
  ('library.manage',      'library',    'Manage research library'),
  ('calendar.read',       'calendar',   'Read calendar'),
  ('calendar.write',      'calendar',   'Write calendar events'),
  ('reports.view',        'reports',    'View reports'),
  ('reports.export',      'reports',    'Export reports'),
  ('import.run',          'import',     'Run data imports'),
  ('users.read',          'users',      'Read users and their roles'),
  ('users.manage',        'users',      'Assign/revoke non-owner roles, (de)activate users'),
  ('roles.manage',        'users',      'Grant/revoke Super Admin and edit role permissions'),
  ('settings.read',       'settings',   'Read office settings'),
  ('settings.manage',     'settings',   'Change office settings'),
  ('audit.read',          'audit',      'Read audit log'),
  ('subscriptions.manage','subscriptions','Manage plans and subscriptions'),
  ('portal.access',       'portal',     'Use the student/researcher portal'),
  ('research.use',        'research',   'Use academic search'),
  ('ai.use',              'ai',         'Use AI research tools');

-- super_admin: everything
insert into public.role_permissions (role_id, permission_code)
select 1, code from public.permissions where module not in ('portal', 'research', 'ai');

-- office_manager: everything operational except roles.manage
insert into public.role_permissions (role_id, permission_code)
select 2, code from public.permissions
where module not in ('portal', 'research', 'ai') and code <> 'roles.manage';

-- accountant
insert into public.role_permissions (role_id, permission_code)
select 3, unnest(array[
  'dashboard.view', 'customers.read', 'orders.read_all', 'services.read',
  'finance.read', 'finance.write', 'payments.confirm', 'expenses.read', 'expenses.write',
  'documents.read', 'calendar.read', 'reports.view', 'reports.export'
]);

-- academic_specialist
insert into public.role_permissions (role_id, permission_code)
select 4, unnest(array[
  'dashboard.view', 'customers.read', 'orders.read_all', 'orders.write', 'services.read',
  'tasks.read_all', 'tasks.manage', 'documents.read', 'documents.write',
  'library.read', 'library.manage', 'calendar.read', 'calendar.write'
]);

-- employee
insert into public.role_permissions (role_id, permission_code)
select 5, unnest(array[
  'dashboard.view', 'customers.read', 'orders.read_assigned', 'services.read',
  'documents.read', 'documents.write', 'library.read', 'calendar.read', 'calendar.write'
]);

-- researcher & student
insert into public.role_permissions (role_id, permission_code)
select r, unnest(array['portal.access', 'research.use', 'ai.use']) from unnest(array[6, 7]) as r;

insert into public.settings (office_id, key, value, is_public) values
  ('00000000-0000-4000-8000-000000000001', 'office.name', '"BAHITH | بحث"', true),
  ('00000000-0000-4000-8000-000000000001', 'office.currency', '"IQD"', true),
  ('00000000-0000-4000-8000-000000000001', 'office.timezone', '"Asia/Baghdad"', true),
  ('00000000-0000-4000-8000-000000000001', 'office.phone', '""', true),
  ('00000000-0000-4000-8000-000000000001', 'office.email', '""', true),
  ('00000000-0000-4000-8000-000000000001', 'office.address', '""', true),
  ('00000000-0000-4000-8000-000000000001', 'security.admin_mfa_required', 'true', false),
  ('00000000-0000-4000-8000-000000000001', 'orders.default_deposit_percent', '50', false);

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER, pinned search_path).
-- Used by RLS policies as (select private.fn(...)) so they are evaluated once per statement.
-- ---------------------------------------------------------------------------
create or replace function private.default_office_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.offices where is_active order by created_at, id limit 1
$$;

create or replace function private.current_office_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.office_id from public.profiles p where p.id = auth.uid()),
    private.default_office_id()
  )
$$;

-- True when the session satisfies the office MFA policy for staff permissions.
create or replace function private.aal_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not coalesce(
        (select (s.value)::boolean
           from public.settings s
          where s.office_id = private.current_office_id()
            and s.key = 'security.admin_mfa_required'),
        true)
$$;

create or replace function private.has_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1
             from public.user_roles ur
             join public.role_permissions rp on rp.role_id = ur.role_id
             join public.profiles pr on pr.id = ur.user_id
            where ur.user_id = auth.uid()
              and ur.office_id = pr.office_id
              and pr.is_active
              and rp.permission_code = p_code)
     and (p_code in ('portal.access', 'research.use', 'ai.use') or private.aal_ok())
$$;

create or replace function private.has_role(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.code = p_code
  )
$$;

-- Staff = holds any staff role (MFA not considered here; permissions enforce MFA).
create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.is_staff
  )
$$;

create or replace function private.max_role_rank(p_user uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(r.rank), 0)::smallint
  from public.user_roles ur join public.roles r on r.id = ur.role_id
  where ur.user_id = p_user
$$;

revoke all on all functions in schema private from public;
grant execute on function
  private.default_office_id(), private.current_office_id(), private.aal_ok(),
  private.has_permission(text), private.has_role(text), private.is_staff(),
  private.max_role_rank(uuid)
to authenticated, service_role;

-- Public RPC: the caller's own effective permissions (used by the app for UI + server checks).
create or replace function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct rp.permission_code order by rp.permission_code), '{}')
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.profiles pr on pr.id = ur.user_id
   where ur.user_id = auth.uid()
     and ur.office_id = pr.office_id
     and pr.is_active
     and (rp.permission_code in ('portal.access', 'research.use', 'ai.use') or private.aal_ok())
$$;

create or replace function public.my_roles()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.code order by r.rank desc), '{}')
  from public.user_roles ur join public.roles r on r.id = ur.role_id
  where ur.user_id = auth.uid()
$$;

revoke all on function public.my_permissions(), public.my_roles() from public, anon;
grant execute on function public.my_permissions(), public.my_roles() to authenticated;

-- ---------------------------------------------------------------------------
-- New auth user -> profile + default portal role.
-- Only 'student' / 'researcher' can be self-selected; staff roles are never taken from metadata.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_office uuid := private.default_office_id();
  v_type public.account_type :=
    case when new.raw_user_meta_data ->> 'account_type' = 'researcher'
         then 'researcher'::public.account_type
         else 'student'::public.account_type end;
  v_locale text := coalesce(nullif(new.raw_user_meta_data ->> 'locale', ''), 'ar');
begin
  if v_locale not in ('ar', 'en', 'ku') then v_locale := 'ar'; end if;

  insert into public.profiles (id, office_id, account_type, full_name, email, locale)
  values (
    new.id, v_office, v_type,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 200),
    new.email, v_locale
  );

  insert into public.user_roles (user_id, role_id, office_id)
  select new.id, r.id, v_office from public.roles r where r.code = v_type::text;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

-- Keep profile email in sync with auth.
create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute function private.handle_user_email_change();

-- Users may edit their own profile, but not privileged columns.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- service_role / migrations (no JWT user) are trusted
  if auth.uid() is null then return new; end if;

  if not private.has_permission('users.manage') then
    if new.office_id is distinct from old.office_id
       or new.account_type is distinct from old.account_type
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'not allowed to change privileged profile fields'
        using errcode = '42501';
    end if;
  elsif new.id = auth.uid() and new.is_active is distinct from old.is_active then
    raise exception 'cannot change own active status' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
before update on public.profiles
for each row execute function private.guard_profile_update();

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function private.set_updated_at();
create trigger universities_set_updated_at before update on public.universities
for each row execute function private.set_updated_at();
create trigger departments_set_updated_at before update on public.departments
for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role management RPCs (the only way the app changes roles).
-- Rules:
--   * caller needs users.manage
--   * caller cannot grant/revoke a role ranked >= their own highest rank,
--     unless they hold roles.manage (super admin)
--   * the last super_admin can never be removed
-- ---------------------------------------------------------------------------
create or replace function public.assign_role(p_user_id uuid, p_role_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.roles%rowtype;
  v_office uuid;
begin
  if not private.has_permission('users.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_role from public.roles where code = p_role_code;
  if not found then raise exception 'unknown role %', p_role_code using errcode = '22023'; end if;

  if not private.has_permission('roles.manage') and v_role.rank >= private.max_role_rank(auth.uid()) then
    raise exception 'cannot grant a role at or above your own level' using errcode = '42501';
  end if;

  select office_id into v_office from public.profiles where id = p_user_id;
  if v_office is null or v_office <> private.current_office_id() then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  insert into public.user_roles (user_id, role_id, office_id, granted_by)
  values (p_user_id, v_role.id, v_office, auth.uid())
  on conflict do nothing;

  if v_role.is_staff then
    update public.profiles set account_type = 'staff' where id = p_user_id;
  end if;
end;
$$;

create or replace function public.revoke_role(p_user_id uuid, p_role_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.roles%rowtype;
begin
  if not private.has_permission('users.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_role from public.roles where code = p_role_code;
  if not found then raise exception 'unknown role %', p_role_code using errcode = '22023'; end if;

  if not private.has_permission('roles.manage') and v_role.rank >= private.max_role_rank(auth.uid()) then
    raise exception 'cannot revoke a role at or above your own level' using errcode = '42501';
  end if;

  if v_role.code = 'super_admin' and (
       select count(*) from public.user_roles where role_id = v_role.id
     ) <= 1 and exists (
       select 1 from public.user_roles where role_id = v_role.id and user_id = p_user_id
     ) then
    raise exception 'cannot remove the last super admin' using errcode = '42501';
  end if;

  delete from public.user_roles
   where user_id = p_user_id and role_id = v_role.id
     and office_id = private.current_office_id();
end;
$$;

create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('users.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot change own active status' using errcode = '42501';
  end if;
  if not private.has_permission('roles.manage')
     and private.max_role_rank(p_user_id) >= private.max_role_rank(auth.uid()) then
    raise exception 'cannot change a user at or above your own level' using errcode = '42501';
  end if;
  update public.profiles set is_active = p_active
   where id = p_user_id and office_id = private.current_office_id();
end;
$$;

revoke all on function public.assign_role(uuid, text), public.revoke_role(uuid, text),
  public.set_user_active(uuid, boolean) from public, anon;
grant execute on function public.assign_role(uuid, text), public.revoke_role(uuid, text),
  public.set_user_active(uuid, boolean) to authenticated;
