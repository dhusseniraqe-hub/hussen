-- =============================================================================
-- Phase 7 — hardening found by the full-stack E2E suite.
--
-- 1. Chat-with-PDF lexical retrieval: `websearch_to_tsquery` ANDs every word, so a
--    natural question ("How many farmers were surveyed in Basra?") matched no chunk
--    and retrieval fell back to the first pages. Questions are now turned into an
--    OR of their meaningful words (prefix match, common question words dropped),
--    ranked by ts_rank_cd — chunks matching more of the question come first.
-- =============================================================================

create or replace function private.question_tsquery(p_text text)
returns tsquery
language sql
immutable
set search_path = ''
as $$
  select case when count(*) = 0 then null
              else to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' | '))
         end
    from (
      select distinct t.lexeme as w
        from unnest(to_tsvector('simple', coalesce(p_text, ''))) t
       where char_length(t.lexeme) >= 3
         and t.lexeme <> all (array[
           -- English question / function words
           'how', 'many', 'much', 'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why',
           'was', 'were', 'are', 'the', 'and', 'for', 'from', 'with', 'this', 'that', 'these', 'those',
           'does', 'did', 'has', 'have', 'had', 'there', 'their', 'into', 'about', 'can', 'could', 'should',
           -- Arabic question / function words
           'ماذا', 'كيف', 'التي', 'الذي', 'الذين', 'هذه', 'هذا', 'ذلك', 'تلك', 'على', 'إلى', 'الى', 'عن',
           'كان', 'كانت', 'هناك', 'لماذا', 'متى', 'أين', 'اين', 'وما', 'وهل'
         ])
       limit 32
    ) words;
$$;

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
  v_q tsquery := private.question_tsquery(p_query);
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

  if v_q is not null then
    return query
      select c.id, c.chunk_index, c.page_number, c.content, ts_rank_cd(c.content_tsv, v_q)::real
        from public.document_chunks c
       where c.document_version_id = v_version and c.content_tsv @@ v_q
       order by 5 desc, c.chunk_index
       limit v_limit;
    if found then return; end if;
  end if;

  return query
    select c.id, c.chunk_index, c.page_number, c.content, 0::real
      from public.document_chunks c
     where c.document_version_id = v_version
     order by c.chunk_index
     limit v_limit;
end;
$$;
grant execute on function public.match_document_chunks(uuid, text, extensions.vector, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Index every foreign key (Supabase linter: unindexed_foreign_keys). Without
--    them, deleting/updating a parent row scans the child table, and RLS paths
--    (user_roles.role_id, office_id filters) do sequential scans as data grows.
--    Guarded by tests/db/performance.test.ts.
-- -----------------------------------------------------------------------------
create index if not exists calendar_events_assigned_to_fk_idx on public.calendar_events (assigned_to);
create index if not exists calendar_events_created_by_fk_idx on public.calendar_events (created_by);
create index if not exists calendar_events_customer_id_fk_idx on public.calendar_events (customer_id);
create index if not exists calendar_events_order_id_fk_idx on public.calendar_events (order_id);
create index if not exists customers_created_by_fk_idx on public.customers (created_by);
create index if not exists document_chunks_office_id_fk_idx on public.document_chunks (office_id);
create index if not exists document_versions_uploaded_by_fk_idx on public.document_versions (uploaded_by);
create index if not exists documents_created_by_fk_idx on public.documents (created_by);
create index if not exists expenses_created_by_fk_idx on public.expenses (created_by);
create index if not exists expenses_receipt_document_id_fk_idx on public.expenses (receipt_document_id);
create index if not exists invoices_created_by_fk_idx on public.invoices (created_by);
create index if not exists invoices_subscription_plan_id_fk_idx on public.invoices (subscription_plan_id);
create index if not exists messages_attachment_document_id_fk_idx on public.messages (attachment_document_id);
create index if not exists messages_office_id_fk_idx on public.messages (office_id);
create index if not exists messages_sender_id_fk_idx on public.messages (sender_id);
create index if not exists notifications_office_id_fk_idx on public.notifications (office_id);
create index if not exists order_status_history_changed_by_fk_idx on public.order_status_history (changed_by);
create index if not exists orders_created_by_fk_idx on public.orders (created_by);
create index if not exists payment_webhook_events_payment_id_fk_idx on public.payment_webhook_events (payment_id);
create index if not exists payments_confirmed_by_fk_idx on public.payments (confirmed_by);
create index if not exists payments_created_by_fk_idx on public.payments (created_by);
create index if not exists payments_payer_profile_id_fk_idx on public.payments (payer_profile_id);
create index if not exists payments_receipt_document_id_fk_idx on public.payments (receipt_document_id);
create index if not exists profiles_department_id_fk_idx on public.profiles (department_id);
create index if not exists profiles_university_id_fk_idx on public.profiles (university_id);
create index if not exists quotations_created_by_fk_idx on public.quotations (created_by);
create index if not exists research_projects_office_id_fk_idx on public.research_projects (office_id);
create index if not exists research_search_log_office_id_fk_idx on public.research_search_log (office_id);
create index if not exists research_sources_created_by_fk_idx on public.research_sources (created_by);
create index if not exists research_sources_document_id_fk_idx on public.research_sources (document_id);
create index if not exists role_permissions_permission_code_fk_idx on public.role_permissions (permission_code);
create index if not exists saved_references_office_id_fk_idx on public.saved_references (office_id);
create index if not exists saved_references_research_source_id_fk_idx on public.saved_references (research_source_id);
create index if not exists settings_updated_by_fk_idx on public.settings (updated_by);
create index if not exists subscriptions_office_id_fk_idx on public.subscriptions (office_id);
create index if not exists subscriptions_plan_id_fk_idx on public.subscriptions (plan_id);
create index if not exists tasks_created_by_fk_idx on public.tasks (created_by);
create index if not exists universities_office_id_fk_idx on public.universities (office_id);
create index if not exists user_roles_granted_by_fk_idx on public.user_roles (granted_by);
create index if not exists user_roles_role_id_fk_idx on public.user_roles (role_id);

-- -----------------------------------------------------------------------------
-- 3. Scheduled maintenance (called by /api/cron/[job] with the service role,
--    or by staff holding the permission). Quotations past valid_until expire
--    (previously only when a student tried to answer one).
-- -----------------------------------------------------------------------------
create or replace function public.expire_quotations()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if auth.uid() is not null and not private.has_permission('orders.write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.quotations set status = 'expired'
   where status = 'sent'
     and valid_until is not null
     and valid_until < (now() at time zone 'Asia/Baghdad')::date
     and (auth.uid() is null or office_id = private.current_office_id());
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.expire_quotations() from public, anon;
grant execute on function public.expire_quotations() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Shared rate-limit store. Serverless instances do not share memory, so the
--    app's fixed-window limiter (login, sign-up, AI, search, mutations) can use
--    this UNLOGGED counter table instead. Service role only: users must not be
--    able to inflate someone else's counter (e.g. lock a victim's login).
-- -----------------------------------------------------------------------------
create unlogged table if not exists private.rate_limits (
  key       text primary key check (char_length(key) <= 300),
  count     int not null,
  reset_at  timestamptz not null
);
create index if not exists rate_limits_reset_idx on private.rate_limits (reset_at);

create or replace function public.rate_limit_hit(p_key text, p_window_ms int)
returns table (count int, reset_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  insert into private.rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => greatest(p_window_ms, 1000) / 1000.0))
  on conflict (key) do update
    set count    = case when r.reset_at <= now() then 1 else r.count + 1 end,
        reset_at = case when r.reset_at <= now() then excluded.reset_at else r.reset_at end
  returning r.count, r.reset_at;
$$;
revoke execute on function public.rate_limit_hit(text, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int) to service_role;

create or replace function public.purge_rate_limits()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if auth.uid() is not null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from private.rate_limits where reset_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.purge_rate_limits() from public, anon, authenticated;
grant execute on function public.purge_rate_limits() to service_role;

-- -----------------------------------------------------------------------------
-- 5. Personal data export: a portal user cannot read `customers` (staff table),
--    but their own customer record is personal data they are entitled to. Returns
--    only rows linked to the caller, without staff-only columns (internal_notes).
-- -----------------------------------------------------------------------------
create or replace function public.my_customer_records()
returns table (
  id uuid, customer_number text, full_name text, phone text, whatsapp text, email text,
  specialization text, academic_level text, study_year int, city text, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.customer_number::text, c.full_name::text, c.phone::text, c.whatsapp::text, c.email::text,
         c.specialization::text, c.academic_level::text, c.study_year::int, c.city::text, c.created_at
    from public.customers c
   where c.profile_id = auth.uid();
$$;
revoke execute on function public.my_customer_records() from public, anon;
grant execute on function public.my_customer_records() to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Account erasure. Deleting an auth user cascades to the profile, and FKs from
--    the payments ledger are ON DELETE SET NULL — which the immutability guard used
--    to reject, so a student with any payment could not be deleted. The guard now
--    allows clearing payer_profile_id / created_by when that profile no longer exists.
--    Guarded by tests/db/performance.test.ts ("account erasure").
-- -----------------------------------------------------------------------------
create or replace function private.payments_before_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_inv_order uuid;
  v_old_payer uuid;
  v_old_creator uuid;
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
  v_old_payer := old.payer_profile_id;
  v_old_creator := old.created_by;
  -- Account erasure: when a profile is deleted, ON DELETE SET NULL clears its id on the
  -- ledger row. Allow exactly that (the referenced profile must be gone); the payment
  -- itself — amount, method, reference — stays immutable for accounting.
  if new.payer_profile_id is null and v_old_payer is not null
     and not exists (select 1 from public.profiles p where p.id = v_old_payer) then
    v_old_payer := null;
  end if;
  if new.created_by is null and v_old_creator is not null
     and not exists (select 1 from public.profiles p where p.id = v_old_creator) then
    v_old_creator := null;
  end if;
  if (new.office_id, new.payment_number, new.invoice_id, new.order_id, new.customer_id, new.payer_profile_id,
      new.amount, new.currency, new.method, new.purpose, new.provider, new.provider_reference,
      new.idempotency_key, new.created_by, new.created_at)
     is distinct from
     (old.office_id, old.payment_number, old.invoice_id, old.order_id, old.customer_id, v_old_payer,
      old.amount, old.currency, old.method, old.purpose, old.provider, old.provider_reference,
      old.idempotency_key, v_old_creator, old.created_at) then
    -- provider_reference may be attached once (pending -> gateway reference)
    if not (old.provider_reference is null and new.provider_reference is not null
            and (new.office_id, new.payment_number, new.invoice_id, new.order_id, new.customer_id,
                 new.payer_profile_id, new.amount, new.currency, new.method, new.purpose, new.provider,
                 new.idempotency_key, new.created_by, new.created_at)
                is not distinct from
                (old.office_id, old.payment_number, old.invoice_id, old.order_id, old.customer_id,
                 v_old_payer, old.amount, old.currency, old.method, old.purpose, old.provider,
                 old.idempotency_key, v_old_creator, old.created_at)) then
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
$function$;
