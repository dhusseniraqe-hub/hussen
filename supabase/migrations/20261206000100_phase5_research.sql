-- =============================================================================
-- BAHITH | Phase 5 — Academic search usage/quota, verified references, library
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Saved references: provenance. `verified` = metadata re-fetched server-side from
-- a scholarly provider by DOI (never taken from the browser as-is).
-- ---------------------------------------------------------------------------
alter table public.saved_references
  add column verified boolean not null default false,
  add column source_providers text[] not null default '{}',
  add column office_id uuid references public.offices (id);

update public.saved_references sr set office_id = p.office_id from public.profiles p where p.id = sr.owner_id and sr.office_id is null;

create or replace function private.saved_references_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.office_id := coalesce(new.office_id, (select office_id from public.profiles where id = new.owner_id));
  -- Only the server (service role / definer RPC) may mark a reference as verified.
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.verified := false;
    elsif new.verified is distinct from old.verified or new.csl_json is distinct from old.csl_json and old.verified then
      new.verified := false;
    end if;
  end if;
  return new;
end;
$$;

create trigger saved_references_defaults before insert or update on public.saved_references
for each row execute function private.saved_references_defaults();

create index if not exists saved_references_owner_idx on public.saved_references (owner_id, created_at desc);

-- Insert a reference whose metadata the SERVER just re-fetched from a provider by DOI.
-- Service role only: API users can never mark their own data as verified.
create or replace function public.save_verified_reference(
  p_owner uuid, p_csl jsonb, p_doi text, p_title text, p_providers text[], p_project_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_project_id is not null and not exists (
       select 1 from public.research_projects where id = p_project_id and owner_id = p_owner) then
    raise exception 'project not found' using errcode = '42501';
  end if;
  insert into public.saved_references (owner_id, project_id, csl_json, doi, title, verified, source_providers)
  values (p_owner, p_project_id, p_csl, nullif(lower(p_doi), ''), left(p_title, 1000), true, coalesce(p_providers, '{}'))
  on conflict (owner_id, doi) where doi is not null
  do update set project_id = coalesce(excluded.project_id, public.saved_references.project_id),
                csl_json = excluded.csl_json, verified = true, source_providers = excluded.source_providers
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Search usage log + daily quota (plan-based for portal users, unlimited for staff)
-- ---------------------------------------------------------------------------
create table public.research_search_log (
  id          bigint generated always as identity primary key,
  office_id   uuid not null references public.offices (id),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  query_hash  text not null check (char_length(query_hash) between 8 and 128),
  providers   text[] not null default '{}',
  created_at  timestamptz not null default now()
);
create index research_search_log_profile_day_idx on public.research_search_log (profile_id, created_at desc);

alter table public.research_search_log enable row level security;
revoke all on public.research_search_log from anon, authenticated;
grant select on public.research_search_log to authenticated;
grant all on public.research_search_log to service_role;

create policy research_search_log_select on public.research_search_log for select to authenticated
  using (profile_id = (select auth.uid())
         or (office_id = (select private.current_office_id()) and (select private.has_permission('reports.view'))));

/** The caller's daily search allowance: null = unlimited (staff with library access). */
create or replace function private.search_daily_limit(p_uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.has_permission('library.read') then null
    else coalesce(
      (select sp.search_requests_daily
         from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id
        where s.profile_id = p_uid and s.status in ('trialing', 'active') and s.current_period_end > now()
        order by sp.search_requests_daily desc limit 1),
      (select sp.search_requests_daily from public.subscription_plans sp
        where sp.code = 'free' and sp.is_active and sp.office_id = private.current_office_id() limit 1),
      30)
  end
$$;
grant execute on function private.search_daily_limit(uuid) to authenticated;

create or replace function public.search_quota()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'used', (select count(*) from public.research_search_log
              where profile_id = auth.uid()
                and created_at >= ((now() at time zone 'Asia/Baghdad')::date::timestamp at time zone 'Asia/Baghdad')),
    'limit', private.search_daily_limit(auth.uid()))
$$;

/** Atomically checks the quota and records one search. */
create or replace function public.record_search(p_query_hash text, p_providers text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int;
  v_used int;
begin
  if v_uid is null or not (private.has_permission('research.use') or private.has_permission('library.read')) then
    raise exception 'research access required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('search:' || v_uid::text));
  v_limit := private.search_daily_limit(v_uid);
  select count(*) into v_used from public.research_search_log
   where profile_id = v_uid
     and created_at >= ((now() at time zone 'Asia/Baghdad')::date::timestamp at time zone 'Asia/Baghdad');
  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_limit);
  end if;
  insert into public.research_search_log (office_id, profile_id, query_hash, providers)
  values (private.current_office_id(), v_uid, p_query_hash, coalesce(p_providers, '{}'));
  return jsonb_build_object('allowed', true, 'used', v_used + 1, 'limit', v_limit);
end;
$$;

revoke all on function public.save_verified_reference(uuid, jsonb, text, text, text[], uuid) from public, anon, authenticated;
grant execute on function public.save_verified_reference(uuid, jsonb, text, text, text[], uuid) to service_role;
revoke all on function public.search_quota(), public.record_search(text, text[]) from public, anon;
grant execute on function public.search_quota(), public.record_search(text, text[]) to authenticated;

-- Library search over the office collection (RLS decides internal vs public visibility).
create index if not exists research_sources_doi_idx on public.research_sources (office_id, doi);
