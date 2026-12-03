-- =============================================================================
-- BAHITH | Phase 6 — AI tools (usage ledger + quotas), RAG chunks, subscriptions
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Effective plan: the live, unexpired subscription with the highest limits,
-- otherwise the office's active "free" plan. Used by every quota.
-- ---------------------------------------------------------------------------
create or replace function private.effective_plan(p_uid uuid)
returns public.subscription_plans
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select sp from public.subscriptions s join public.subscription_plans sp on sp.id = s.plan_id
      where s.profile_id = p_uid and s.status in ('trialing', 'active') and s.current_period_end > now()
      order by sp.ai_requests_monthly desc, sp.search_requests_daily desc limit 1),
    (select sp from public.subscription_plans sp
      where sp.code = 'free' and sp.is_active
        and sp.office_id = (select coalesce(p.office_id, private.current_office_id()) from public.profiles p where p.id = p_uid)
      limit 1))
$$;
revoke all on function private.effective_plan(uuid) from public;
grant execute on function private.effective_plan(uuid) to authenticated, service_role;

-- Search quota now follows the same plan resolution (Phase 5 function, same signature).
create or replace function private.search_daily_limit(p_uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.has_permission('library.read') then null
    else coalesce((private.effective_plan(p_uid)).search_requests_daily, 30)
  end
$$;

-- ---------------------------------------------------------------------------
-- AI usage ledger: reservation → completion.
--   ai_begin()  (authenticated) checks permission + monthly quota atomically and
--               reserves a 'pending' row that already counts against the quota.
--   ai_finish() (service role only) records tokens, cost and final status, so a
--               user can never under-report their own usage.
-- ---------------------------------------------------------------------------
alter table public.ai_usage drop constraint if exists ai_usage_status_check;
alter table public.ai_usage add constraint ai_usage_status_check
  check (status in ('pending', 'ok', 'error', 'blocked'));
alter table public.ai_usage
  add column if not exists cache_read_tokens  int not null default 0 check (cache_read_tokens >= 0),
  add column if not exists cache_write_tokens int not null default 0 check (cache_write_tokens >= 0),
  add column if not exists finished_at timestamptz,
  add column if not exists error_code text check (error_code is null or error_code ~ '^[a-z_]{2,40}$');
create index if not exists ai_usage_office_created_idx on public.ai_usage (office_id, created_at desc);

create or replace function private.month_start_baghdad()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (date_trunc('month', now() at time zone 'Asia/Baghdad')) at time zone 'Asia/Baghdad'
$$;

create or replace function private.ai_monthly_limit(p_uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((private.effective_plan(p_uid)).ai_requests_monthly, 0)
$$;
revoke all on function private.ai_monthly_limit(uuid) from public;
grant execute on function private.ai_monthly_limit(uuid) to authenticated, service_role;

create or replace function public.ai_quota()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage
              where profile_id = auth.uid() and status in ('ok', 'pending')
                and created_at >= private.month_start_baghdad()),
    'limit', private.ai_monthly_limit(auth.uid()),
    'plan', (private.effective_plan(auth.uid())).code,
    'period_start', private.month_start_baghdad())
$$;
revoke all on function public.ai_quota() from public, anon;
grant execute on function public.ai_quota() to authenticated;

create or replace function public.ai_begin(p_tool text, p_provider text, p_model text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_office uuid;
  v_limit int;
  v_used int;
  v_id bigint;
begin
  if v_uid is null or not private.has_permission('ai.use') then
    raise exception 'ai access required' using errcode = '42501';
  end if;
  if p_tool !~ '^[a-z_]{2,40}$' or p_provider !~ '^[a-z0-9_-]{2,40}$' or char_length(p_model) not between 1 and 100 then
    raise exception 'invalid usage descriptor' using errcode = '22023';
  end if;
  -- Serialise reservations per user so concurrent requests cannot overshoot the quota.
  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || v_uid::text, 0));
  select office_id into v_office from public.profiles where id = v_uid;
  v_limit := private.ai_monthly_limit(v_uid);
  select count(*) into v_used from public.ai_usage
   where profile_id = v_uid and status in ('ok', 'pending') and created_at >= private.month_start_baghdad();

  if v_used >= v_limit then
    insert into public.ai_usage (office_id, profile_id, tool, provider, model, status, error_code, finished_at)
    values (v_office, v_uid, p_tool, p_provider, p_model, 'blocked', 'quota_exceeded', now());
    return null;
  end if;

  insert into public.ai_usage (office_id, profile_id, tool, provider, model, status)
  values (v_office, v_uid, p_tool, p_provider, p_model, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.ai_begin(text, text, text) from public, anon;
grant execute on function public.ai_begin(text, text, text) to authenticated;

create or replace function public.ai_finish(
  p_id bigint,
  p_status text,
  p_model text,
  p_input_tokens int,
  p_output_tokens int,
  p_cache_read_tokens int,
  p_cache_write_tokens int,
  p_cost_usd numeric,
  p_request_id text,
  p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('ok', 'error') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.ai_usage
     set status = p_status,
         model = coalesce(nullif(p_model, ''), model),
         input_tokens = greatest(coalesce(p_input_tokens, 0), 0),
         output_tokens = greatest(coalesce(p_output_tokens, 0), 0),
         cache_read_tokens = greatest(coalesce(p_cache_read_tokens, 0), 0),
         cache_write_tokens = greatest(coalesce(p_cache_write_tokens, 0), 0),
         cost_usd = greatest(coalesce(p_cost_usd, 0), 0),
         request_id = left(p_request_id, 200),
         error_code = p_error_code,
         finished_at = now()
   where id = p_id and status = 'pending';
  if not found then
    raise exception 'usage reservation not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.ai_finish(bigint, text, text, int, int, int, int, numeric, text, text) from public, anon, authenticated;
grant execute on function public.ai_finish(bigint, text, text, int, int, int, int, numeric, text, text) to service_role;

-- Office AI usage report (staff with reports.view).
create or replace function public.ai_usage_report(p_from date, p_to date)
returns table (tool text, requests bigint, blocked bigint, errors bigint, input_tokens bigint, output_tokens bigint, cost_usd numeric, users bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.tool,
         count(*) filter (where u.status = 'ok'),
         count(*) filter (where u.status = 'blocked'),
         count(*) filter (where u.status = 'error'),
         coalesce(sum(u.input_tokens + u.cache_read_tokens + u.cache_write_tokens), 0),
         coalesce(sum(u.output_tokens), 0),
         coalesce(sum(u.cost_usd), 0),
         count(distinct u.profile_id)
    from public.ai_usage u
   where private.has_permission('reports.view')
     and u.office_id = private.current_office_id()
     and u.created_at >= (p_from::timestamp at time zone 'Asia/Baghdad')
     and u.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Baghdad')
   group by u.tool
   order by 2 desc
$$;
grant execute on function public.ai_usage_report(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- RAG: processing state on documents, lexical index on chunks, retrieval RPC.
-- Chunks are written only by the server (service role) after the owner consented.
-- ---------------------------------------------------------------------------
alter table public.documents
  add column if not exists ai_status text not null default 'none'
    check (ai_status in ('none', 'processing', 'ready', 'failed')),
  add column if not exists ai_error text check (ai_error is null or ai_error ~ '^[a-z_]{2,40}$'),
  add column if not exists ai_processed_at timestamptz;

alter table public.document_chunks
  add column if not exists content_tsv tsvector generated always as (to_tsvector('simple', content)) stored,
  add column if not exists embedding_model text;
create index if not exists document_chunks_tsv_idx on public.document_chunks using gin (content_tsv);
create index if not exists document_chunks_version_idx on public.document_chunks (document_version_id, chunk_index);

-- Consent may be given or withdrawn only by the owner (or document staff); processing
-- state only by the server. Withdrawing consent deletes derived chunks.
create or replace function private.documents_guard_ai()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(current_setting('bahith.ai_trusted', true), '') = 'on' then
    return new;  -- service role / consent-withdrawal cleanup
  end if;
  if (new.ai_status, new.ai_error, new.ai_processed_at) is distinct from (old.ai_status, old.ai_error, old.ai_processed_at) then
    raise exception 'AI processing state is managed by the server' using errcode = '42501';
  end if;
  if new.ai_processing_consent is distinct from old.ai_processing_consent
     and old.owner_profile_id is distinct from auth.uid() and not private.has_permission('documents.write') then
    raise exception 'only the owner can change AI consent' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger documents_guard_ai before update on public.documents
for each row execute function private.documents_guard_ai();

create or replace function private.documents_ai_consent_withdrawn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.ai_processing_consent and not new.ai_processing_consent then
    delete from public.document_chunks c
     using public.document_versions v
     where v.id = c.document_version_id and v.document_id = new.id;
    perform set_config('bahith.ai_trusted', 'on', true);
    update public.documents set ai_status = 'none', ai_error = null, ai_processed_at = null where id = new.id;
    perform set_config('bahith.ai_trusted', 'off', true);
  end if;
  return null;
end;
$$;
create trigger documents_ai_consent_withdrawn after update of ai_processing_consent on public.documents
for each row execute function private.documents_ai_consent_withdrawn();

-- Inserts on documents: new rows always start unprocessed.
create or replace function private.documents_ai_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.ai_status := 'none';
    new.ai_error := null;
    new.ai_processed_at := null;
  end if;
  return new;
end;
$$;
create trigger documents_ai_defaults before insert on public.documents
for each row execute function private.documents_ai_defaults();

/**
 * Retrieval for "chat with document". SECURITY INVOKER: RLS on documents/chunks
 * decides visibility. Uses the vector index when a query embedding is supplied,
 * otherwise lexical ranking; falls back to the opening chunks when nothing matches.
 */
create or replace function public.match_document_chunks(
  p_document_id uuid,
  p_query text,
  p_query_embedding extensions.vector default null,
  p_limit int default 8
)
returns table (id bigint, chunk_index int, page_number int, content text, score real)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_version uuid;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 20);
begin
  select v.id into v_version
    from public.documents d
    join public.document_versions v on v.document_id = d.id and v.version = d.current_version
   where d.id = p_document_id and d.ai_processing_consent and d.ai_status = 'ready';
  if v_version is null then
    return;
  end if;

  if p_query_embedding is not null then
    return query
      select c.id, c.chunk_index, c.page_number, c.content,
             (1 - (c.embedding operator(extensions.<=>) p_query_embedding))::real
        from public.document_chunks c
       where c.document_version_id = v_version and c.embedding is not null
       order by c.embedding operator(extensions.<=>) p_query_embedding
       limit v_limit;
    if found then return; end if;
  end if;

  return query
    select c.id, c.chunk_index, c.page_number, c.content,
           ts_rank_cd(c.content_tsv, q)::real
      from public.document_chunks c, websearch_to_tsquery('simple', coalesce(p_query, '')) q
     where c.document_version_id = v_version and c.content_tsv @@ q
     order by 5 desc, c.chunk_index
     limit v_limit;
  if found then return; end if;

  return query
    select c.id, c.chunk_index, c.page_number, c.content, 0::real
      from public.document_chunks c
     where c.document_version_id = v_version
     order by c.chunk_index
     limit v_limit;
end;
$$;
grant execute on function public.match_document_chunks(uuid, text, extensions.vector, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Subscriptions: invoice-backed purchase, activation on full payment.
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column if not exists subscription_plan_id uuid references public.subscription_plans (id) on delete restrict,
  add column if not exists billing_period text check (billing_period is null or billing_period in ('monthly', 'yearly'));
alter table public.invoices add constraint invoices_subscription_shape
  check (subscription_plan_id is null or (profile_id is not null and order_id is null and billing_period is not null));
-- At most one open subscription invoice per student.
create unique index if not exists invoices_one_open_subscription_idx on public.invoices (profile_id)
  where subscription_plan_id is not null and status in ('issued', 'partially_paid');

create or replace function private.activate_subscription(p_invoice uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_live public.subscriptions%rowtype;
  v_step interval;
  v_start timestamptz := now();
begin
  select * into v_inv from public.invoices where id = p_invoice;
  select * into v_plan from public.subscription_plans where id = v_inv.subscription_plan_id;
  v_step := case v_inv.billing_period when 'yearly' then interval '1 year' else interval '1 month' end;

  select * into v_live from public.subscriptions
   where profile_id = v_inv.profile_id and status in ('trialing', 'active', 'past_due')
   for update;
  if found and v_live.plan_id = v_plan.id and v_live.current_period_end > now() then
    -- Renewal of the same plan: extend from the current end.
    update public.subscriptions
       set current_period_end = v_live.current_period_end + v_step, status = 'active',
           billing_period = v_inv.billing_period, cancel_at_period_end = false
     where id = v_live.id;
  else
    if found then
      update public.subscriptions set status = 'cancelled', cancel_at_period_end = false where id = v_live.id;
    end if;
    insert into public.subscriptions (office_id, profile_id, plan_id, status, billing_period, current_period_start, current_period_end)
    values (v_inv.office_id, v_inv.profile_id, v_plan.id, 'active', v_inv.billing_period, v_start, v_start + v_step);
  end if;

  perform private.notify(v_inv.profile_id, 'subscription.activated', v_plan.name_ar, '/portal/plans',
                         jsonb_build_object('plan', v_plan.code));
end;
$$;

create or replace function private.invoices_subscription_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.subscription_plan_id is not null and new.status = 'paid' and old.status <> 'paid' then
    perform private.activate_subscription(new.id);
  end if;
  return null;
end;
$$;
-- No column list: status is derived in the BEFORE trigger when amount_paid changes.
create trigger invoices_subscription_paid after update on public.invoices
for each row execute function private.invoices_subscription_paid();

/**
 * Student chooses a plan.
 *   free plan  → switch immediately (no invoice)
 *   paid plan  → issue (or reuse) one open subscription invoice; payment activates it.
 * Returns {kind: 'activated'} or {kind: 'invoice', invoice_id}.
 */
create or replace function public.portal_choose_plan(p_plan_id uuid, p_period text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_office uuid;
  v_plan public.subscription_plans%rowtype;
  v_price numeric;
  v_inv uuid;
begin
  if p_period not in ('monthly', 'yearly') then
    raise exception 'invalid period' using errcode = '22023';
  end if;
  select office_id into v_office from public.profiles where id = v_uid;
  select * into v_plan from public.subscription_plans
   where id = p_plan_id and is_active and office_id = v_office;
  if not found then
    raise exception 'plan not found' using errcode = 'P0002';
  end if;
  v_price := case p_period when 'yearly' then v_plan.price_yearly else v_plan.price_monthly end;

  if v_price = 0 then
    update public.subscriptions set status = 'cancelled', cancel_at_period_end = false
     where profile_id = v_uid and status in ('trialing', 'active', 'past_due');
    insert into public.subscriptions (office_id, profile_id, plan_id, status, billing_period, current_period_start, current_period_end)
    values (v_office, v_uid, v_plan.id, 'active', p_period, now(), now() + interval '100 years');
    return jsonb_build_object('kind', 'activated');
  end if;

  -- Replace an unpaid open invoice for a different choice; keep one that already has payments.
  select id into v_inv from public.invoices
   where profile_id = v_uid and subscription_plan_id is not null and status in ('issued', 'partially_paid')
   for update;
  if found then
    if exists (select 1 from public.payments p where p.invoice_id = v_inv and p.status in ('pending', 'confirmed')) then
      raise exception 'an open subscription invoice already has payments' using errcode = '23514';
    end if;
    update public.invoices set status = 'void' where id = v_inv;
  end if;

  insert into public.invoices (office_id, profile_id, subtotal, status, due_date, notes,
                               subscription_plan_id, billing_period, created_by)
  values (v_office, v_uid, v_price, 'issued',
          (now() at time zone 'Asia/Baghdad')::date + 7, 'subscription:' || v_plan.code || ':' || p_period,
          v_plan.id, p_period, v_uid)
  returning id into v_inv;
  return jsonb_build_object('kind', 'invoice', 'invoice_id', v_inv);
end;
$$;
grant execute on function public.portal_choose_plan(uuid, text) to authenticated;

/** Transfer-receipt payment for the student's own open subscription invoice (staff confirm). */
create or replace function public.portal_submit_subscription_payment(
  p_invoice_id uuid,
  p_method public.payment_method,
  p_reference text,
  p_document_id uuid,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_inv public.invoices%rowtype;
  v_pending numeric;
  v_amount numeric;
  v_id uuid;
begin
  select * into v_inv from public.invoices
   where id = p_invoice_id and profile_id = v_uid and subscription_plan_id is not null
     and status in ('issued', 'partially_paid')
   for update;
  if not found then
    raise exception 'invoice not found' using errcode = 'P0002';
  end if;
  if p_method not in ('bank_transfer', 'zaincash', 'qi_card', 'vee_pay') then
    raise exception 'unsupported method' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_reference, '')), '') is null and p_document_id is null then
    raise exception 'reference or receipt required' using errcode = '23514';
  end if;
  select coalesce(sum(amount), 0) into v_pending from public.payments where invoice_id = v_inv.id and status = 'pending';
  v_amount := v_inv.balance - v_pending;
  if v_amount <= 0 then
    raise exception 'payment already submitted' using errcode = '23514';
  end if;
  if p_document_id is not null and not exists (
       select 1 from public.documents d where d.id = p_document_id and d.owner_profile_id = v_uid) then
    raise exception 'receipt not found' using errcode = '42501';
  end if;

  insert into public.payments (office_id, invoice_id, payer_profile_id, amount, method, purpose, status,
                               provider, provider_reference, idempotency_key, receipt_document_id, created_by)
  values (v_inv.office_id, v_inv.id, v_uid, v_amount, p_method, 'subscription', 'pending',
          'receipt', nullif(btrim(p_reference), ''), p_idempotency_key, p_document_id, v_uid)
  returning id into v_id;

  perform private.notify_permission(v_inv.office_id, 'payments.confirm', 'payment.submitted', coalesce(v_inv.invoice_number, ''),
                                    '/admin/payments', jsonb_build_object('invoice_number', v_inv.invoice_number, 'amount', v_amount));
  return v_id;
end;
$$;
grant execute on function public.portal_submit_subscription_payment(uuid, public.payment_method, text, uuid, text) to authenticated;

/** Stop renewal at the end of the current period (no refund logic here). */
create or replace function public.portal_cancel_subscription()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
begin
  update public.subscriptions set cancel_at_period_end = true
   where profile_id = v_uid and status in ('trialing', 'active', 'past_due');
  if not found then
    raise exception 'no active subscription' using errcode = 'P0002';
  end if;
end;
$$;
grant execute on function public.portal_cancel_subscription() to authenticated;

/** Staff (subscriptions.manage) grant a plan manually, e.g. cash at the office or a scholarship. */
create or replace function public.admin_grant_subscription(p_profile_id uuid, p_plan_id uuid, p_period text, p_periods int default 1)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_office uuid := private.current_office_id();
  v_id uuid;
begin
  if not private.has_permission('subscriptions.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_period not in ('monthly', 'yearly') or p_periods not between 1 and 24 then
    raise exception 'invalid period' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_profile_id and p.office_id = v_office and p.is_active) then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.subscription_plans sp where sp.id = p_plan_id and sp.office_id = v_office) then
    raise exception 'plan not found' using errcode = 'P0002';
  end if;
  update public.subscriptions set status = 'cancelled', cancel_at_period_end = false
   where profile_id = p_profile_id and status in ('trialing', 'active', 'past_due');
  insert into public.subscriptions (office_id, profile_id, plan_id, status, billing_period, current_period_start, current_period_end)
  values (v_office, p_profile_id, p_plan_id, 'active', p_period, now(),
          now() + (case p_period when 'yearly' then interval '1 year' else interval '1 month' end) * p_periods)
  returning id into v_id;
  perform private.notify(p_profile_id, 'subscription.activated', '', '/portal/plans', '{}');
  return v_id;
end;
$$;
grant execute on function public.admin_grant_subscription(uuid, uuid, text, int) to authenticated;

-- Students must not edit subscriptions/plans directly (RLS already limits writes to
-- subscriptions.manage); expired subscriptions are flipped lazily by this helper,
-- callable by staff or a scheduled job (service role).
create or replace function public.expire_subscriptions()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if auth.uid() is not null and not private.has_permission('subscriptions.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.subscriptions set status = 'expired'
   where status in ('trialing', 'active', 'past_due') and current_period_end <= now()
     and (auth.uid() is null or office_id = private.current_office_id());
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
grant execute on function public.expire_subscriptions() to authenticated, service_role;
