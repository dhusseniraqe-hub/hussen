-- =============================================================================
-- BAHITH | Phase 4 — Student portal: service requests, quotations, revisions,
--                    receipt payments, chat read state, notifications
--
-- Portal users never get direct write access to orders/payments/customers.
-- Every portal action is a SECURITY DEFINER function that (1) requires
-- portal.access, (2) proves ownership through private.my_customer_ids(),
-- and (3) still goes through the same table triggers (state machine, ledger).
-- =============================================================================

alter table public.orders
  add column estimated_price numeric(14, 2) check (estimated_price >= 0);

-- ---------------------------------------------------------------------------
-- Trusted portal operations may change price/deposit (quotation acceptance).
-- The flag is set only inside definer functions below; API roles cannot run set_config.
-- ---------------------------------------------------------------------------
create or replace function private.orders_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trusted boolean := coalesce(current_setting('bahith.trusted_op', true), '') = 'on'
                    or coalesce(current_setting('bahith.sync_paid', true), '') = 'on';
begin
  if new.amount_paid is distinct from old.amount_paid
     and coalesce(current_setting('bahith.sync_paid', true), '') <> 'on' then
    raise exception 'amount_paid is derived from payments' using errcode = '42501';
  end if;

  if new.office_id is distinct from old.office_id or new.order_number is distinct from old.order_number then
    raise exception 'order identity is immutable' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not public.order_status_transition_allowed(old.status, new.status) then
      raise exception 'invalid order status transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'completed' then
      new.progress := 100;
      new.delivered_at := coalesce(new.delivered_at, now());
    end if;
    if new.status = 'cancelled' and coalesce(btrim(new.cancel_reason), '') = '' then
      raise exception 'cancel_reason is required' using errcode = '23514';
    end if;
  end if;

  if auth.uid() is not null and not v_trusted and not private.has_permission('orders.write') then
    if (new.customer_id, new.service_id, new.title, new.price, new.discount, new.deposit_required,
        new.due_date, new.assigned_to, new.priority, new.order_date, new.archived_at, new.estimated_price)
       is distinct from
       (old.customer_id, old.service_id, old.title, old.price, old.discount, old.deposit_required,
        old.due_date, old.assigned_to, old.priority, old.order_date, old.archived_at, old.estimated_price) then
      raise exception 'only status, progress and details may be updated' using errcode = '42501';
    end if;
  end if;

  if new.assigned_to is distinct from old.assigned_to and auth.uid() is not null and not v_trusted
     and not private.has_permission('orders.assign') then
    raise exception 'orders.assign permission required' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Notifications. Text is rendered client-side from (type, data) in the user's
-- language; title/body are a plain fallback.
-- ---------------------------------------------------------------------------
create or replace function private.notify(
  p_recipient uuid, p_type text, p_title text, p_link text, p_data jsonb default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (office_id, recipient_id, type, title, link, data)
  select p.office_id, p.id, p_type, left(p_title, 300), p_link, coalesce(p_data, '{}')
    from public.profiles p
   where p.id = p_recipient and p.is_active
$$;

create or replace function private.notify_permission(
  p_office uuid, p_permission text, p_type text, p_title text, p_link text, p_data jsonb default '{}', p_exclude uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (office_id, recipient_id, type, title, link, data)
  select distinct p.office_id, p.id, p_type, left(p_title, 300), p_link, coalesce(p_data, '{}')
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id and ur.office_id = p.office_id
    join public.role_permissions rp on rp.role_id = ur.role_id and rp.permission_code = p_permission
   where p.office_id = p_office and p.is_active and p.id is distinct from p_exclude
$$;

revoke all on function private.notify(uuid, text, text, text, jsonb),
  private.notify_permission(uuid, text, text, text, text, jsonb, uuid) from public;
grant execute on function private.notify(uuid, text, text, text, jsonb),
  private.notify_permission(uuid, text, text, text, text, jsonb, uuid) to authenticated, service_role;

create or replace function private.customer_profile(p_customer_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select profile_id from public.customers where id = p_customer_id
$$;
grant execute on function private.customer_profile(uuid) to authenticated, service_role;

-- Order status changes → tell the student
create or replace function private.orders_notify_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := private.customer_profile(new.customer_id);
begin
  if new.status is distinct from old.status and v_student is not null and v_student is distinct from auth.uid() then
    perform private.notify(v_student, 'order.status', coalesce(new.order_number, ''), '/portal/orders/' || new.id,
                           jsonb_build_object('order_number', new.order_number, 'status', new.status));
  end if;
  return null;
end;
$$;

create trigger orders_notify_status after update of status on public.orders
for each row execute function private.orders_notify_status();

-- New chat message → notify the other side
create or replace function private.messages_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_student uuid;
begin
  select * into v_order from public.orders where id = new.order_id;
  v_student := private.customer_profile(v_order.customer_id);
  if new.sender_id = v_student then
    if v_order.assigned_to is not null then
      perform private.notify(v_order.assigned_to, 'message.new', coalesce(v_order.order_number, ''),
                             '/admin/orders/' || v_order.id, jsonb_build_object('order_number', v_order.order_number));
    else
      perform private.notify_permission(v_order.office_id, 'orders.read_all', 'message.new', coalesce(v_order.order_number, ''),
                                        '/admin/orders/' || v_order.id, jsonb_build_object('order_number', v_order.order_number));
    end if;
  elsif not new.is_internal and v_student is not null then
    perform private.notify(v_student, 'message.new', coalesce(v_order.order_number, ''),
                           '/portal/orders/' || v_order.id, jsonb_build_object('order_number', v_order.order_number));
  end if;
  return null;
end;
$$;

create trigger messages_notify after insert on public.messages
for each row execute function private.messages_notify();

-- Payment confirmed / refunded → tell the payer
create or replace function private.payments_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to uuid := coalesce(new.payer_profile_id, private.customer_profile(new.customer_id));
begin
  if new.status is distinct from old.status and new.status in ('confirmed', 'failed', 'refunded') and v_to is not null then
    perform private.notify(v_to, 'payment.' || new.status::text, coalesce(new.payment_number, ''),
                           case when new.order_id is not null then '/portal/orders/' || new.order_id else '/portal/invoices' end,
                           jsonb_build_object('payment_number', new.payment_number, 'amount', new.amount));
  end if;
  return null;
end;
$$;

create trigger payments_notify after update of status on public.payments
for each row execute function private.payments_notify();

-- ---------------------------------------------------------------------------
-- Portal users may only attach documents to their own orders/customer record.
-- ---------------------------------------------------------------------------
create or replace function private.documents_guard_portal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or private.has_permission('documents.write') then
    return new;
  end if;
  if new.owner_profile_id is distinct from auth.uid() or new.visibility <> 'customer' then
    raise exception 'portal documents must be owned by the uploader and customer-visible' using errcode = '42501';
  end if;
  if new.order_id is not null then
    if not exists (select 1 from public.orders o
                    where o.id = new.order_id and o.customer_id in (select private.my_customer_ids())) then
      raise exception 'order not found' using errcode = '42501';
    end if;
    new.customer_id := (select customer_id from public.orders where id = new.order_id);
  elsif new.customer_id is not null and new.customer_id not in (select private.my_customer_ids()) then
    raise exception 'customer not found' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger documents_guard_portal before insert or update on public.documents
for each row execute function private.documents_guard_portal();

-- ---------------------------------------------------------------------------
-- Portal: submit a service request
-- ---------------------------------------------------------------------------
create or replace function private.require_portal()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_permission('portal.access') then
    raise exception 'portal access required' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;
grant execute on function private.require_portal() to authenticated;

create or replace function public.portal_submit_request(
  p_service_id uuid,
  p_title text,
  p_details text,
  p_academic_level public.academic_level default null,
  p_pages int default null,
  p_language text default null,
  p_due_date date default null,
  p_urgent boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_profile public.profiles%rowtype;
  v_customer uuid;
  v_estimate numeric;
  v_id uuid;
  v_number text;
begin
  select * into v_profile from public.profiles where id = v_uid;

  if not exists (select 1 from public.services s
                  where s.id = p_service_id and s.is_active and s.is_public and s.office_id = v_profile.office_id) then
    raise exception 'service not available' using errcode = '23503';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 then
    raise exception 'title required' using errcode = '23514';
  end if;

  select id into v_customer from public.customers
   where profile_id = v_uid and office_id = v_profile.office_id;
  if v_customer is null then
    insert into public.customers (office_id, profile_id, full_name, phone, email, university_id, department_id,
                                  academic_level, source, created_by)
    values (v_profile.office_id, v_uid, coalesce(nullif(btrim(v_profile.full_name), ''), v_profile.email::text, 'Student'),
            v_profile.phone, v_profile.email, v_profile.university_id, v_profile.department_id,
            v_profile.academic_level, 'portal', v_uid)
    returning id into v_customer;
  end if;

  -- anti-spam: at most 5 unanswered portal requests per student
  if (select count(*) from public.orders
       where customer_id = v_customer and source = 'portal' and status = 'new' and archived_at is null) >= 5 then
    raise exception 'too many open requests' using errcode = '53400';
  end if;

  select q.total into v_estimate
    from public.quote_service_price(p_service_id, coalesce(p_academic_level, v_profile.academic_level),
                                    greatest(coalesce(p_pages, 1), 1), coalesce(p_urgent, false)) q;

  insert into public.orders (office_id, customer_id, service_id, title, details, academic_level, pages, language,
                             due_date, priority, source, estimated_price, created_by)
  values (v_profile.office_id, v_customer, p_service_id, left(btrim(p_title), 300), left(p_details, 20000),
          coalesce(p_academic_level, v_profile.academic_level), p_pages,
          case when p_language in ('ar', 'en', 'ku', 'other') then p_language end,
          p_due_date, case when p_urgent then 'urgent'::public.order_priority else 'normal' end,
          'portal', v_estimate, v_uid)
  returning id, order_number into v_id, v_number;

  perform private.notify_permission(v_profile.office_id, 'orders.write', 'order.submitted', v_number,
                                    '/admin/orders/' || v_id, jsonb_build_object('order_number', v_number));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------------
create or replace function public.send_quotation(p_quotation_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order uuid;
  v_status public.order_status;
  v_number text;
  v_customer uuid;
begin
  update public.quotations set status = 'sent', sent_at = now()
   where id = p_quotation_id and status = 'draft'
  returning order_id into v_order;
  if v_order is null then
    raise exception 'quotation not found or not a draft' using errcode = 'P0002';
  end if;
  select status, order_number, customer_id into v_status, v_number, v_customer from public.orders where id = v_order;
  if v_status = 'new' then
    update public.orders set status = 'quotation' where id = v_order;
  end if;
  perform private.notify(private.customer_profile(v_customer), 'quotation.sent', coalesce(v_number, ''),
                         '/portal/orders/' || v_order, jsonb_build_object('order_number', v_number));
end;
$$;

create or replace function public.portal_respond_quotation(p_quotation_id uuid, p_accept boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_q public.quotations%rowtype;
  v_o public.orders%rowtype;
  v_next public.order_status;
begin
  select q.* into v_q from public.quotations q
    join public.orders o on o.id = q.order_id
   where q.id = p_quotation_id and o.customer_id in (select private.my_customer_ids())
   for update of q;
  if not found then
    raise exception 'quotation not found' using errcode = 'P0002';
  end if;
  if v_q.status <> 'sent' then
    raise exception 'quotation is not awaiting a response' using errcode = '23514';
  end if;
  select * into v_o from public.orders where id = v_q.order_id for update;

  if v_q.valid_until is not null and v_q.valid_until < (now() at time zone 'Asia/Baghdad')::date then
    update public.quotations set status = 'expired' where id = v_q.id;
    raise exception 'quotation expired' using errcode = '23514';
  end if;

  perform set_config('bahith.trusted_op', 'on', true);
  perform set_config('bahith.status_note', coalesce(left(btrim(p_note), 1000), ''), true);

  if p_accept then
    if v_q.amount < v_o.amount_paid then
      raise exception 'quotation below amount already paid' using errcode = '23514';
    end if;
    update public.quotations set status = 'accepted', responded_at = now() where id = v_q.id;
    update public.quotations set status = 'expired' where order_id = v_q.order_id and status = 'sent' and id <> v_q.id;
    v_next := case when v_q.deposit_amount > v_o.amount_paid then 'awaiting_payment' else 'in_progress' end;
    update public.orders
       set price = v_q.amount, discount = 0, deposit_required = v_q.deposit_amount,
           status = case when public.order_status_transition_allowed(status, v_next) then v_next else status end
     where id = v_o.id;
  else
    update public.quotations set status = 'rejected', responded_at = now() where id = v_q.id;
    if v_o.status = 'quotation' then
      update public.orders set status = 'new' where id = v_o.id;
    end if;
  end if;

  perform set_config('bahith.trusted_op', 'off', true);
  perform set_config('bahith.status_note', '', true);
  perform private.notify_permission(v_o.office_id, 'orders.write',
                                    case when p_accept then 'quotation.accepted' else 'quotation.rejected' end,
                                    coalesce(v_o.order_number, ''), '/admin/orders/' || v_o.id,
                                    jsonb_build_object('order_number', v_o.order_number), v_uid);
end;
$$;

-- ---------------------------------------------------------------------------
-- Revision request after delivery
-- ---------------------------------------------------------------------------
create or replace function public.portal_request_revision(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_o public.orders%rowtype;
begin
  select * into v_o from public.orders
   where id = p_order_id and customer_id in (select private.my_customer_ids()) for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if v_o.status not in ('ready_for_delivery', 'completed') then
    raise exception 'revision not available in this status' using errcode = '23514';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'describe the requested changes' using errcode = '23514';
  end if;

  perform set_config('bahith.trusted_op', 'on', true);
  perform set_config('bahith.status_note', left(btrim(p_note), 1000), true);
  update public.orders set status = 'revision' where id = v_o.id;
  perform set_config('bahith.trusted_op', 'off', true);
  perform set_config('bahith.status_note', '', true);

  insert into public.messages (office_id, order_id, sender_id, body)
  values (v_o.office_id, v_o.id, v_uid, left(btrim(p_note), 5000));
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment by transfer receipt (pending until an accountant confirms)
-- ---------------------------------------------------------------------------
create or replace function public.portal_submit_payment(
  p_order_id uuid,
  p_amount numeric,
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
  v_o public.orders%rowtype;
  v_pending numeric;
  v_id uuid;
begin
  select * into v_o from public.orders
   where id = p_order_id and customer_id in (select private.my_customer_ids());
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if v_o.status in ('cancelled', 'new', 'quotation') or v_o.total <= 0 then
    raise exception 'payment not available yet' using errcode = '23514';
  end if;
  if p_method not in ('bank_transfer', 'zaincash', 'qi_card', 'vee_pay') then
    raise exception 'unsupported method' using errcode = '22023';
  end if;
  select coalesce(sum(amount), 0) into v_pending from public.payments where order_id = v_o.id and status = 'pending';
  if p_amount is null or p_amount <= 0 or p_amount > v_o.remaining - v_pending then
    raise exception 'amount exceeds remaining balance' using errcode = '23514';
  end if;
  if p_document_id is not null and not exists (
       select 1 from public.documents d where d.id = p_document_id and d.owner_profile_id = v_uid) then
    raise exception 'receipt not found' using errcode = '42501';
  end if;

  insert into public.payments (office_id, order_id, customer_id, payer_profile_id, amount, method, purpose, status,
                               provider, provider_reference, idempotency_key, receipt_document_id, created_by)
  values (v_o.office_id, v_o.id, v_o.customer_id, v_uid, p_amount, p_method,
          case when v_o.amount_paid < v_o.deposit_required then 'deposit'::public.payment_purpose else 'installment' end,
          'pending', 'receipt', nullif(btrim(p_reference), ''), p_idempotency_key, p_document_id, v_uid)
  returning id into v_id;

  perform private.notify_permission(v_o.office_id, 'payments.confirm', 'payment.submitted', coalesce(v_o.order_number, ''),
                                    '/admin/orders/' || v_o.id, jsonb_build_object('order_number', v_o.order_number, 'amount', p_amount));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Chat read receipts & notification helpers
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_messages_read(p_order_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
  v_staff boolean := private.has_permission('orders.read_all') or private.has_permission('orders.read_assigned');
begin
  if not exists (
    select 1 from public.orders o
     where o.id = p_order_id
       and (o.customer_id in (select private.my_customer_ids())
            or private.has_permission('orders.read_all')
            or (o.assigned_to = auth.uid() and private.has_permission('orders.read_assigned')))) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  update public.messages set read_at = now()
   where order_id = p_order_id and sender_id <> auth.uid() and read_at is null and (v_staff or not is_internal);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns int
language sql
security invoker
set search_path = ''
as $$
  with u as (
    update public.notifications set read_at = now() where recipient_id = auth.uid() and read_at is null returning 1
  )
  select count(*)::int from u
$$;

-- Notification rows may only have read_at changed by their recipient.
create or replace function private.notifications_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and (new.recipient_id, new.type, new.title, new.link, new.data, new.office_id)
     is distinct from (old.recipient_id, old.type, old.title, old.link, old.data, old.office_id) then
    raise exception 'only read state can change' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger notifications_guard before update on public.notifications
for each row execute function private.notifications_guard();

revoke all on function public.portal_submit_request(uuid, text, text, public.academic_level, int, text, date, boolean),
  public.send_quotation(uuid), public.portal_respond_quotation(uuid, boolean, text),
  public.portal_request_revision(uuid, text),
  public.portal_submit_payment(uuid, numeric, public.payment_method, text, uuid, text),
  public.mark_order_messages_read(uuid), public.mark_all_notifications_read() from public, anon;
grant execute on function public.portal_submit_request(uuid, text, text, public.academic_level, int, text, date, boolean),
  public.send_quotation(uuid), public.portal_respond_quotation(uuid, boolean, text),
  public.portal_request_revision(uuid, text),
  public.portal_submit_payment(uuid, numeric, public.payment_method, text, uuid, text),
  public.mark_order_messages_read(uuid), public.mark_all_notifications_read() to authenticated;

-- Staff need to read the sender names shown in a student's chat; students see staff
-- names only through this narrow function (no access to the profiles table).
create or replace function public.order_participants(p_order_id uuid)
returns table (id uuid, full_name text, is_staff boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
                                     where ur.user_id = p.id and r.is_staff)
    from public.profiles p
   where p.id in (select m.sender_id from public.messages m where m.order_id = p_order_id)
     and exists (
       select 1 from public.orders o
        where o.id = p_order_id
          and (o.customer_id in (select private.my_customer_ids())
               or private.has_permission('orders.read_all')
               or (o.assigned_to = auth.uid() and private.has_permission('orders.read_assigned'))))
$$;
revoke all on function public.order_participants(uuid) from public, anon;
grant execute on function public.order_participants(uuid) to authenticated;

create index if not exists messages_unread_idx on public.messages (order_id) where read_at is null;
