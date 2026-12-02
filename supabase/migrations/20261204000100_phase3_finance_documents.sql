-- =============================================================================
-- BAHITH | Phase 3 — Invoicing, payments linkage, salaries, documents,
--                    calendar feed, reports
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Invoices
--   * at most one non-void invoice per order
--   * an order invoice's paid amount = confirmed payments on the order or the invoice
--   * a paid invoice cannot be voided
-- ---------------------------------------------------------------------------
create unique index invoices_one_active_per_order on public.invoices (order_id)
  where order_id is not null and status <> 'void';

create or replace function private.recalc_invoice_paid(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices%rowtype;
  v_paid numeric(14, 2);
begin
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or v_inv.status = 'void' then return; end if;
  select coalesce(sum(p.amount), 0) into v_paid
    from public.payments p
   where p.status = 'confirmed'
     and (p.invoice_id = v_inv.id or (v_inv.order_id is not null and p.order_id = v_inv.order_id));
  if v_paid > v_inv.subtotal - v_inv.discount then
    raise exception 'payment exceeds invoice total (paid %, total %)', v_paid, v_inv.subtotal - v_inv.discount
      using errcode = '23514';
  end if;
  perform set_config('bahith.sync_paid', 'on', true);
  update public.invoices set amount_paid = v_paid where id = v_inv.id;
  perform set_config('bahith.sync_paid', 'off', true);
end;
$$;

-- Replace the Phase 1 sync to also cover invoices linked through the order.
create or replace function private.payments_sync_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric(14, 2);
  v_total numeric(14, 2);
  v_inv uuid;
begin
  if new.order_id is not null then
    select coalesce(sum(amount), 0) into v_paid
      from public.payments where order_id = new.order_id and status = 'confirmed';
    select total into v_total from public.orders where id = new.order_id for update;
    if v_paid > v_total then
      raise exception 'payment exceeds order total (paid %, total %)', v_paid, v_total using errcode = '23514';
    end if;
    perform set_config('bahith.sync_paid', 'on', true);
    update public.orders set amount_paid = v_paid where id = new.order_id;
    perform set_config('bahith.sync_paid', 'off', true);
  end if;

  for v_inv in
    select i.id from public.invoices i
     where i.status <> 'void'
       and (i.id = new.invoice_id or (new.order_id is not null and i.order_id = new.order_id))
  loop
    perform private.recalc_invoice_paid(v_inv);
  end loop;
  return null;
end;
$$;

create or replace function private.invoices_guard_void()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'void' and old.status <> 'void' and old.amount_paid > 0 then
    raise exception 'an invoice with payments cannot be voided; refund first' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger invoices_guard_void before update of status on public.invoices
for each row execute function private.invoices_guard_void();

create or replace function public.create_invoice_from_order(
  p_order_id uuid,
  p_due_date date default null,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_id uuid;
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'cannot invoice a cancelled order' using errcode = '23514';
  end if;
  insert into public.invoices (office_id, customer_id, order_id, subtotal, discount, due_date, notes, status)
  values (v_order.office_id, v_order.customer_id, v_order.id, v_order.price, v_order.discount,
          p_due_date, nullif(btrim(p_notes), ''), 'issued')
  returning id into v_id;
  perform private.recalc_invoice_paid(v_id);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Salaries: one expense row per active employee per month (idempotent)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER because payroll staff (accountants) may record expenses
-- without being allowed to browse employee records; permission is checked explicitly.
create or replace function public.generate_salaries(p_period date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date := date_trunc('month', p_period)::date;
  v_office uuid := private.current_office_id();
  v_count int;
begin
  if not private.has_permission('expenses.write') then
    raise exception 'expenses.write permission required' using errcode = '42501';
  end if;
  insert into public.expenses (office_id, category, description, amount, employee_id, salary_period, expense_date, paid_to, created_by)
  select v_office, 'salary',
         'راتب ' || to_char(v_period, 'YYYY-MM') || ' — ' || e.full_name,
         e.base_salary, e.id, v_period,
         least((v_period + interval '1 month - 1 day')::date, (now() at time zone 'Asia/Baghdad')::date),
         e.full_name, auth.uid()
    from public.employees e
   where e.is_active and coalesce(e.base_salary, 0) > 0
     and e.office_id = v_office
  on conflict (employee_id, salary_period) where category = 'salary' do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Documents
--   * API users can never self-certify a scan result: inserts start as 'pending'
--     and only the service role (after scanning) may change scan_status.
--   * the storage path must live in the caller's office folder (and their own
--     portal folder for portal users).
-- ---------------------------------------------------------------------------
create or replace function private.document_versions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_office uuid;
begin
  select office_id into v_office from public.documents where id = new.document_id;
  if new.storage_bucket <> 'documents' or split_part(new.storage_path, '/', 1) <> v_office::text then
    raise exception 'invalid storage path' using errcode = '23514';
  end if;
  if auth.uid() is not null then
    new.scan_status := 'pending';
    new.scanned_at := null;
    new.uploaded_by := auth.uid();
    if not (
      (split_part(new.storage_path, '/', 2) = 'office' and private.has_permission('documents.write'))
      or (split_part(new.storage_path, '/', 2) = 'portal' and split_part(new.storage_path, '/', 3) = auth.uid()::text)
    ) then
      raise exception 'invalid storage path' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger document_versions_guard before insert on public.document_versions
for each row execute function private.document_versions_guard();

-- Next version number, serialised per document.
create or replace function public.add_document_version(
  p_document_id uuid,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_checksum text default null,
  p_page_count int default null
)
returns table (id uuid, version int)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_version int;
begin
  if not exists (select 1 from public.documents d where d.id = p_document_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_document_id::text));
  select coalesce(max(v.version), 0) + 1 into v_version from public.document_versions v where v.document_id = p_document_id;
  return query
  insert into public.document_versions as dv
    (document_id, version, storage_path, file_name, mime_type, size_bytes, checksum_sha256, page_count)
  values (p_document_id, v_version, p_storage_path, p_file_name, p_mime_type, p_size_bytes, p_checksum, p_page_count)
  returning dv.id, dv.version;
end;
$$;

-- ---------------------------------------------------------------------------
-- Calendar feed: explicit events + order deadlines + task due dates (RLS-scoped)
-- ---------------------------------------------------------------------------
create or replace function public.calendar_feed(p_from timestamptz, p_to timestamptz)
returns table (
  kind text,
  id uuid,
  title text,
  starts_at timestamptz,
  ends_at timestamptz,
  all_day boolean,
  event_type text,
  href text,
  status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select 'event', e.id, e.title, e.starts_at, e.ends_at, e.all_day, e.type::text,
         case when e.order_id is not null then '/admin/orders/' || e.order_id end, null
    from public.calendar_events e
   where e.starts_at < p_to and coalesce(e.ends_at, e.starts_at) >= p_from
  union all
  select 'order_due', o.id, coalesce(o.order_number, '') || ' — ' || o.title,
         (o.due_date::timestamp at time zone 'Asia/Baghdad'), null, true, 'deadline',
         '/admin/orders/' || o.id, o.status::text
    from public.orders o
   where o.due_date is not null and o.archived_at is null and o.status not in ('completed', 'cancelled')
     and (o.due_date::timestamp at time zone 'Asia/Baghdad') >= p_from
     and (o.due_date::timestamp at time zone 'Asia/Baghdad') < p_to
  union all
  select 'task_due', t.id, t.title, t.due_at, null, false, 'reminder',
         case when t.order_id is not null then '/admin/orders/' || t.order_id else '/admin/tasks' end, t.status::text
    from public.tasks t
   where t.due_at >= p_from and t.due_at < p_to and t.status not in ('done', 'cancelled')
  order by 4
$$;

-- ---------------------------------------------------------------------------
-- Reports (SECURITY INVOKER: figures only include rows the caller may read)
-- Date ranges are Baghdad calendar days, inclusive.
-- ---------------------------------------------------------------------------
create or replace function public.report_finance(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with pay as (
    select p.* from public.payments p
     where p.status in ('confirmed', 'refunded')
       and (p.paid_at at time zone 'Asia/Baghdad')::date between p_from and p_to
  ),
  exp as (
    select e.* from public.expenses e where e.expense_date between p_from and p_to
  )
  select jsonb_build_object(
    'revenue', (select coalesce(sum(amount), 0) from pay where status = 'confirmed'),
    'refunded', (select coalesce(sum(amount), 0) from pay where status = 'refunded'),
    'expenses', (select coalesce(sum(amount), 0) from exp),
    'payments_count', (select count(*) from pay where status = 'confirmed'),
    'by_method', coalesce((select jsonb_agg(jsonb_build_object('key', method, 'amount', total, 'count', n) order by total desc)
                             from (select method::text, sum(amount) total, count(*) n from pay where status = 'confirmed' group by 1) x), '[]'),
    'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'revenue', r, 'expenses', e) order by m)
                            from (select m, sum(r) r, sum(e) e from (
                                    select to_char((paid_at at time zone 'Asia/Baghdad'), 'YYYY-MM') m, amount r, 0 e from pay where status = 'confirmed'
                                    union all
                                    select to_char(expense_date, 'YYYY-MM'), 0, amount from exp) u group by m) y), '[]'),
    'expenses_by_category', coalesce((select jsonb_agg(jsonb_build_object('key', category, 'amount', total) order by total desc)
                                        from (select category, sum(amount) total from exp group by 1) z), '[]'),
    'receivables', (select coalesce(sum(remaining), 0) from public.orders
                     where status <> 'cancelled' and archived_at is null and remaining > 0),
    'invoices_outstanding', (select coalesce(sum(balance), 0) from public.invoices where status in ('issued', 'partially_paid')),
    'invoices_overdue', (select count(*) from public.invoices
                          where status in ('issued', 'partially_paid') and due_date < (now() at time zone 'Asia/Baghdad')::date)
  )
$$;

create or replace function public.report_operations(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with o as (
    select * from public.orders where order_date between p_from and p_to and archived_at is null
  ),
  done as (
    select * from o where status = 'completed' and delivered_at is not null
  )
  select jsonb_build_object(
    'created', (select count(*) from o),
    'completed', (select count(*) from done),
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'open', (select count(*) from o where status not in ('completed', 'cancelled')),
    'billed', (select coalesce(sum(total), 0) from o where status <> 'cancelled'),
    'on_time_rate', (select round(100.0 * count(*) filter (
                        where due_date is null or (delivered_at at time zone 'Asia/Baghdad')::date <= due_date)
                        / nullif(count(*), 0), 0) from done),
    'avg_turnaround_days', (select round(avg(((delivered_at at time zone 'Asia/Baghdad')::date - order_date)::numeric), 1) from done),
    'by_status', coalesce((select jsonb_agg(jsonb_build_object('key', s, 'count', n) order by n desc)
                             from (select status::text s, count(*) n from o group by 1) x), '[]'),
    'by_service', coalesce((select jsonb_agg(jsonb_build_object('key', coalesce(sv.name_ar, '—'), 'key_en', sv.name_en, 'count', n, 'amount', amt) order by n desc)
                              from (select service_id, count(*) n, sum(total) filter (where status <> 'cancelled') amt from o group by 1) x
                              left join public.services sv on sv.id = x.service_id), '[]'),
    'by_assignee', coalesce((select jsonb_agg(jsonb_build_object('key', coalesce(p.full_name, '—'), 'count', n, 'completed', c) order by n desc)
                               from (select assigned_to, count(*) n, count(*) filter (where status = 'completed') c from o group by 1) x
                               left join public.profiles p on p.id = x.assigned_to), '[]')
  )
$$;

create or replace function public.customer_statement(p_customer_id uuid)
returns table (entry_date date, kind text, reference text, description text, debit numeric, credit numeric, balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with entries as (
    select o.order_date as d, 'order' as k, o.order_number as ref, o.title as descr, o.total as debit, 0::numeric as credit, o.created_at as ts
      from public.orders o
     where o.customer_id = p_customer_id and o.status <> 'cancelled'
    union all
    select (p.paid_at at time zone 'Asia/Baghdad')::date, 'payment', p.payment_number, p.method::text, 0, p.amount, p.paid_at
      from public.payments p
     where p.customer_id = p_customer_id and p.status in ('confirmed', 'refunded')
    union all
    select (p.updated_at at time zone 'Asia/Baghdad')::date, 'refund', p.payment_number, p.method::text, p.amount, 0, p.updated_at
      from public.payments p
     where p.customer_id = p_customer_id and p.status = 'refunded'
  )
  select d, k, ref, descr, debit, credit,
         sum(debit - credit) over (order by d, ts, k rows between unbounded preceding and current row)
    from entries
   order by d, ts, k
$$;

revoke all on function public.create_invoice_from_order(uuid, date, text), public.generate_salaries(date),
  public.add_document_version(uuid, text, text, text, bigint, text, int),
  public.calendar_feed(timestamptz, timestamptz), public.report_finance(date, date),
  public.report_operations(date, date), public.customer_statement(uuid) from public, anon;
grant execute on function public.create_invoice_from_order(uuid, date, text), public.generate_salaries(date),
  public.add_document_version(uuid, text, text, text, bigint, text, int),
  public.calendar_feed(timestamptz, timestamptz), public.report_finance(date, date),
  public.report_operations(date, date), public.customer_statement(uuid) to authenticated;
grant execute on function private.recalc_invoice_paid(uuid) to authenticated, service_role;
