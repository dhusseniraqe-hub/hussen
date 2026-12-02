-- =============================================================================
-- BAHITH | 1000 — Storage buckets & policies, Realtime, read-model RPCs
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Private buckets. Downloads only through short-lived signed URLs issued by the server.
-- Path convention:
--   documents: {office_id}/office/{document_id}/v{version}-{uuid}.{ext}       (staff)
--              {office_id}/portal/{profile_id}/{document_id}/v{version}-{uuid}.{ext} (portal owner)
--   avatars:   {profile_id}/{uuid}.{ext}
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('documents', 'documents', false, 52428800, array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/csv', 'image/png', 'image/jpeg', 'image/webp']),
  ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy documents_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (select private.current_office_id())::text
         and (select private.has_permission('documents.read')));
create policy documents_staff_write on storage.objects for insert to authenticated
  with check (bucket_id = 'documents'
              and (storage.foldername(name))[1] = (select private.current_office_id())::text
              and (storage.foldername(name))[2] = 'office'
              and (select private.has_permission('documents.write')));
create policy documents_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (select private.current_office_id())::text
         and (select private.has_permission('documents.delete')));

create policy documents_portal_read on storage.objects for select to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (select private.current_office_id())::text
         and (storage.foldername(name))[2] = 'portal'
         and (storage.foldername(name))[3] = (select auth.uid())::text);
create policy documents_portal_write on storage.objects for insert to authenticated
  with check (bucket_id = 'documents'
              and (storage.foldername(name))[1] = (select private.current_office_id())::text
              and (storage.foldername(name))[2] = 'portal'
              and (storage.foldername(name))[3] = (select auth.uid())::text
              and (select private.has_permission('portal.access')));

create policy avatars_owner_all on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Realtime (order chat, notifications, live order status). RLS applies to subscribers.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.notifications, public.orders;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Read-model RPCs (SECURITY INVOKER: callers only ever see rows RLS allows)
-- ---------------------------------------------------------------------------
create or replace function public.global_search(p_query text, p_limit int default 5)
returns table (kind text, id uuid, title text, subtitle text, href text)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           least(greatest(coalesce(p_limit, 5), 1), 20) as lim
    where char_length(btrim(coalesce(p_query, ''))) >= 2
  )
  (select 'customer', c.id, c.full_name, coalesce(c.customer_number, '') || ' · ' || coalesce(c.phone, ''),
          '/admin/customers/' || c.id
     from public.customers c, q
    where c.archived_at is null
      and (c.full_name ilike q.pat or c.phone ilike q.pat or c.customer_number ilike q.pat or c.email::text ilike q.pat)
    order by c.created_at desc limit (select lim from q))
  union all
  (select 'order', o.id, o.title, o.order_number || ' · ' || o.status::text, '/admin/orders/' || o.id
     from public.orders o, q
    where o.archived_at is null and (o.title ilike q.pat or o.order_number ilike q.pat)
    order by o.created_at desc limit (select lim from q))
  union all
  (select 'service', s.id, s.name_ar, coalesce(s.name_en, ''), '/admin/services/' || s.id
     from public.services s, q
    where (s.name_ar ilike q.pat or s.name_en ilike q.pat)
      and (select private.has_permission('services.read'))
    order by s.sort_order limit (select lim from q))
  union all
  (select 'source', r.id, r.title, coalesce(r.journal, '') || ' ' || coalesce(r.year::text, ''), '/admin/library/' || r.id
     from public.research_sources r, q
    where (r.title ilike q.pat or r.doi::text ilike q.pat)
      and (select private.has_permission('library.read'))
    order by r.created_at desc limit (select lim from q))
$$;

create or replace function public.dashboard_kpis()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Baghdad')::date as d)
  select jsonb_build_object(
    'customers_total',      (select count(*) from public.customers where archived_at is null),
    'customers_new_30d',    (select count(*) from public.customers where created_at >= now() - interval '30 days'),
    'orders_total',         (select count(*) from public.orders where archived_at is null),
    'orders_open',          (select count(*) from public.orders where status not in ('completed', 'cancelled') and archived_at is null),
    'orders_overdue',       (select count(*) from public.orders, today
                              where status not in ('completed', 'cancelled') and due_date < today.d and archived_at is null),
    'orders_completed_30d', (select count(*) from public.orders where status = 'completed' and delivered_at >= now() - interval '30 days'),
    'revenue_30d',          (select coalesce(sum(amount), 0) from public.payments
                              where status = 'confirmed' and paid_at >= now() - interval '30 days'),
    'expenses_30d',         (select coalesce(sum(amount), 0) from public.expenses, today
                              where expense_date > today.d - 30),
    'receivables',          (select coalesce(sum(remaining), 0) from public.orders
                              where status not in ('cancelled') and archived_at is null and remaining > 0)
  )
$$;

create or replace function public.dashboard_revenue_series(p_days int default 30)
returns table (day date, revenue numeric, expenses numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with days as (
    select generate_series(
      (now() at time zone 'Asia/Baghdad')::date - (least(greatest(p_days, 7), 366) - 1),
      (now() at time zone 'Asia/Baghdad')::date,
      interval '1 day')::date as day
  )
  select d.day,
         coalesce((select sum(p.amount) from public.payments p
                    where p.status = 'confirmed' and (p.paid_at at time zone 'Asia/Baghdad')::date = d.day), 0),
         coalesce((select sum(e.amount) from public.expenses e where e.expense_date = d.day), 0)
    from days d
   order by d.day
$$;

create or replace function public.orders_by_status()
returns table (status public.order_status, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.status, count(*) from public.orders o where o.archived_at is null group by o.status
$$;

revoke all on function public.global_search(text, int), public.dashboard_kpis(),
  public.dashboard_revenue_series(int), public.orders_by_status() from public, anon;
grant execute on function public.global_search(text, int), public.dashboard_kpis(),
  public.dashboard_revenue_series(int), public.orders_by_status() to authenticated;
