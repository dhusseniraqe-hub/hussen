-- =============================================================================
-- BAHITH | Phase 2 — Operations: customers, orders, services, employees, tasks
-- Business rules & read models on top of the Phase 1 schema.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Customers: identity immutable; archiving requires customers.archive
-- ---------------------------------------------------------------------------
create or replace function private.customers_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.office_id is distinct from old.office_id or new.customer_number is distinct from old.customer_number then
    raise exception 'customer identity is immutable' using errcode = '42501';
  end if;
  if new.archived_at is distinct from old.archived_at and auth.uid() is not null
     and not private.has_permission('customers.archive') then
    raise exception 'customers.archive permission required' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger customers_guard_update before update on public.customers
for each row execute function private.customers_guard_update();

-- A portal account can be linked to at most one customer (already unique per office);
-- the linked profile must be a portal (non-staff) account in the same office.
create or replace function private.customers_check_profile_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.profile_id is not null and (tg_op = 'INSERT' or new.profile_id is distinct from old.profile_id) then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.profile_id and p.office_id = new.office_id and p.account_type in ('student', 'researcher')
    ) then
      raise exception 'linked account must be a portal account in the same office' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger customers_check_profile_link before insert or update of profile_id on public.customers
for each row execute function private.customers_check_profile_link();

-- ---------------------------------------------------------------------------
-- Assignees (orders.assigned_to, tasks.assigned_to) must be active staff of the same office
-- ---------------------------------------------------------------------------
create or replace function private.ensure_staff_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    if not exists (
      select 1 from public.profiles p
      join public.user_roles ur on ur.user_id = p.id and ur.office_id = p.office_id
      join public.roles r on r.id = ur.role_id and r.is_staff
      where p.id = new.assigned_to and p.office_id = new.office_id and p.is_active
    ) then
      raise exception 'assignee must be an active staff member' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_ensure_staff_assignee before insert or update of assigned_to on public.orders
for each row execute function private.ensure_staff_assignee();
create trigger tasks_ensure_staff_assignee before insert or update of assigned_to on public.tasks
for each row execute function private.ensure_staff_assignee();

-- Tasks linked to an order must belong to the same office
create or replace function private.tasks_check_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.order_id is not null
     and not exists (select 1 from public.orders o where o.id = new.order_id and o.office_id = new.office_id) then
    raise exception 'order not found' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger tasks_check_order before insert or update of order_id on public.tasks
for each row execute function private.tasks_check_order();

-- ---------------------------------------------------------------------------
-- Order status change with an optional note recorded in the history
-- ---------------------------------------------------------------------------
create or replace function private.orders_log_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(current_setting('bahith.status_note', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
    values (new.id, null, new.status, v_note, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
    values (new.id, old.status, new.status,
            coalesce(v_note, case when new.status = 'cancelled' then new.cancel_reason end), auth.uid());
  end if;
  return null;
end;
$$;

-- SECURITY INVOKER: the caller's RLS update policy and the orders guard trigger apply.
create or replace function public.change_order_status(
  p_order_id uuid,
  p_status public.order_status,
  p_note text default null,
  p_cancel_reason text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform set_config('bahith.status_note', coalesce(left(btrim(p_note), 1000), ''), true);
  update public.orders
     set status = p_status,
         cancel_reason = case when p_status = 'cancelled' then nullif(btrim(p_cancel_reason), '') else cancel_reason end
   where id = p_order_id;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  perform set_config('bahith.status_note', '', true);
end;
$$;

-- Recompute the order price from its line items (server-side sum, no client math).
create or replace function public.sync_order_price_from_items(p_order_id uuid)
returns numeric
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total numeric(14, 2);
begin
  select coalesce(sum(line_total), 0) into v_total from public.order_items where order_id = p_order_id;
  update public.orders
     set price = v_total,
         discount = least(discount, v_total),
         deposit_required = least(deposit_required, v_total - least(discount, v_total))
   where id = p_order_id;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Price calculator (used by admin order form now, student smart calculator in Phase 4)
-- Picks the most specific active rule valid today: exact academic level > any level.
-- IQD amounts are rounded to whole dinars.
-- ---------------------------------------------------------------------------
create or replace function public.quote_service_price(
  p_service_id uuid,
  p_level public.academic_level default null,
  p_units numeric default 1,
  p_urgent boolean default false
)
returns table (
  pricing_unit text,
  unit_price numeric,
  units numeric,
  min_price numeric,
  urgent_multiplier numeric,
  total numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with s as (
    select id, pricing_unit, base_price from public.services where id = p_service_id and is_active
  ),
  rule as (
    select sp.unit_price, sp.min_price, sp.urgent_multiplier
      from public.service_prices sp, s
     where sp.service_id = s.id and sp.is_active
       and sp.valid_from <= (now() at time zone 'Asia/Baghdad')::date
       and (sp.valid_to is null or sp.valid_to >= (now() at time zone 'Asia/Baghdad')::date)
       and (sp.academic_level = p_level or sp.academic_level is null)
     order by (sp.academic_level is not null) desc, sp.valid_from desc
     limit 1
  ),
  calc as (
    select s.pricing_unit,
           coalesce(rule.unit_price, s.base_price) as unit_price,
           case when s.pricing_unit = 'fixed' then 1 else greatest(coalesce(p_units, 1), 0) end as units,
           coalesce(rule.min_price, 0) as min_price,
           coalesce(rule.urgent_multiplier, 1.5) as urgent_multiplier
      from s left join rule on true
  )
  select c.pricing_unit, c.unit_price, c.units, c.min_price, c.urgent_multiplier,
         round(greatest(c.min_price, c.unit_price * c.units) * case when p_urgent then c.urgent_multiplier else 1 end, 0)
    from calc c
$$;

-- ---------------------------------------------------------------------------
-- Staff workload & productivity (SECURITY INVOKER → counts only what the caller may see)
-- ---------------------------------------------------------------------------
create or replace function public.staff_workload(p_days int default 30)
returns table (
  profile_id uuid,
  full_name text,
  open_orders bigint,
  overdue_orders bigint,
  completed_orders bigint,
  on_time_rate numeric,
  open_tasks bigint,
  done_tasks bigint,
  avg_rating numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with since as (select now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 366)) as t),
       today as (select (now() at time zone 'Asia/Baghdad')::date as d),
       staff as (
         select p.id, p.full_name from public.profiles p
          where p.account_type = 'staff' and p.is_active
            and p.office_id = (select private.current_office_id())
       )
  select st.id,
         st.full_name,
         (select count(*) from public.orders o
           where o.assigned_to = st.id and o.status not in ('completed', 'cancelled') and o.archived_at is null),
         (select count(*) from public.orders o, today
           where o.assigned_to = st.id and o.status not in ('completed', 'cancelled')
             and o.due_date < today.d and o.archived_at is null),
         (select count(*) from public.orders o, since
           where o.assigned_to = st.id and o.status = 'completed' and o.delivered_at >= since.t),
         (select round(100.0 * count(*) filter (
                   where o.due_date is null or (o.delivered_at at time zone 'Asia/Baghdad')::date <= o.due_date)
                 / nullif(count(*), 0), 0)
            from public.orders o, since
           where o.assigned_to = st.id and o.status = 'completed' and o.delivered_at >= since.t),
         (select count(*) from public.tasks t
           where t.assigned_to = st.id and t.status not in ('done', 'cancelled')),
         (select count(*) from public.tasks t, since
           where t.assigned_to = st.id and t.status = 'done' and t.completed_at >= since.t),
         (select round(avg(t.rating), 1) from public.tasks t, since
           where t.assigned_to = st.id and t.rating is not null and t.completed_at >= since.t)
    from staff st
   order by 3 desc, 2
$$;

-- Staff directory for assignment pickers (any staff member with dashboard access).
create or replace function public.assignable_staff()
returns table (id uuid, full_name text, email text, roles text[])
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.email::text,
         array_agg(r.code order by r.rank desc)
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id and ur.office_id = p.office_id
    join public.roles r on r.id = ur.role_id and r.is_staff
   where p.is_active
     and p.office_id = private.current_office_id()
     and private.has_permission('dashboard.view')
   group by p.id, p.full_name, p.email
   order by p.full_name
$$;

revoke all on function public.change_order_status(uuid, public.order_status, text, text),
  public.sync_order_price_from_items(uuid),
  public.quote_service_price(uuid, public.academic_level, numeric, boolean),
  public.staff_workload(int), public.assignable_staff() from public, anon;
grant execute on function public.change_order_status(uuid, public.order_status, text, text),
  public.sync_order_price_from_items(uuid),
  public.quote_service_price(uuid, public.academic_level, numeric, boolean),
  public.staff_workload(int), public.assignable_staff() to authenticated;
-- Price quotes are public information (catalog prices); the student calculator uses this in Phase 4.
grant execute on function public.quote_service_price(uuid, public.academic_level, numeric, boolean) to anon;

-- Helpful indexes for Phase 2 list screens
create index if not exists orders_office_created_idx on public.orders (office_id, created_at desc) where archived_at is null;
create index if not exists customers_office_created_idx on public.customers (office_id, created_at desc);
create index if not exists tasks_office_status_idx on public.tasks (office_id, status, due_at);
