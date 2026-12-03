-- =============================================================================
-- BAHITH | 0800 — Audit log (append-only, written by triggers only)
-- =============================================================================

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  office_id   uuid references public.offices (id) on delete set null,
  actor_id    uuid,              -- auth.uid() at the time (no FK: survives user deletion)
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'AUTH', 'EXPORT', 'CUSTOM')),
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  changed_fields text[],
  created_at  timestamptz not null default now()
);
create index audit_logs_office_created_idx on public.audit_logs (office_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changed text[];
begin
  -- never store large/irrelevant columns in the log
  v_old := v_old - 'embedding' - 'updated_at';
  v_new := v_new - 'embedding' - 'updated_at';

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), '{}') into v_changed
      from jsonb_each(v_new) n
     where n.value is distinct from (v_old -> n.key);
    if cardinality(v_changed) = 0 then
      return null;
    end if;
  end if;

  insert into public.audit_logs (office_id, actor_id, action, table_name, record_id, old_data, new_data, changed_fields)
  values (
    nullif(v_row ->> 'office_id', '')::uuid,
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'key'),
    v_old,
    v_new,
    v_changed
  );
  return null;
end;
$$;

-- Attach to sensitive tables
do $$
declare
  t text;
begin
  foreach t in array array[
    'offices', 'profiles', 'user_roles', 'role_permissions', 'settings',
    'customers', 'employees', 'services', 'service_prices',
    'orders', 'quotations', 'invoices', 'payments', 'expenses',
    'documents', 'document_versions', 'research_sources',
    'subscription_plans', 'subscriptions'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function private.audit_row_change()',
      t || '_audit', t);
  end loop;
end;
$$;

-- Append-only enforcement (even for table owner paths through the API)
create or replace function private.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update before update or delete on public.audit_logs
for each row execute function private.audit_logs_immutable();
