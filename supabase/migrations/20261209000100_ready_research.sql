-- =============================================================================
-- BAHITH | Ready-made research store
--   The office publishes finished research files (Word) with a summary, table of
--   contents and price. Anyone can browse published items; a signed-in student buys
--   one through an invoice (transfer + receipt, confirmed by an accountant). Full
--   payment grants a permanent purchase; the file is downloadable only by buyers.
--   The file itself is an office document (documents bucket, office folder), so it
--   goes through the existing upload pipeline (type sniffing, malware scan, versions).
-- =============================================================================

create table public.ready_research (
  id                 uuid primary key default gen_random_uuid(),
  office_id          uuid not null default private.current_office_id() references public.offices (id),
  title              text not null check (char_length(btrim(title)) between 3 and 300),
  field              text check (field is null or char_length(field) <= 120),
  academic_level     public.academic_level,
  language           text not null default 'ar' check (language in ('ar', 'en', 'ku')),
  pages              int check (pages is null or pages between 1 and 2000),
  summary            text not null check (char_length(btrim(summary)) between 10 and 4000),
  table_of_contents  text check (table_of_contents is null or char_length(table_of_contents) <= 8000),
  price              numeric(14, 2) not null check (price > 0),
  document_id        uuid references public.documents (id) on delete restrict,
  is_published       boolean not null default false,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (not is_published or document_id is not null)
);
create index ready_research_office_idx on public.ready_research (office_id, is_published, created_at desc);
create index ready_research_document_idx on public.ready_research (document_id);
create index ready_research_created_by_idx on public.ready_research (created_by);

create trigger ready_research_set_updated_at before update on public.ready_research
for each row execute function private.set_updated_at();

-- The file must be an office document of the same office; publishing needs an uploaded version.
create or replace function private.ready_research_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents%rowtype;
begin
  if new.document_id is not null then
    select * into v_doc from public.documents where id = new.document_id;
    if not found or v_doc.office_id <> new.office_id then
      raise exception 'document not found' using errcode = '23503';
    end if;
  end if;
  if new.is_published and (v_doc.id is null or v_doc.current_version < 1 or v_doc.archived_at is not null) then
    raise exception 'a published item needs an uploaded file' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger ready_research_guard before insert or update on public.ready_research
for each row execute function private.ready_research_guard();

create table public.ready_research_purchases (
  id                 uuid primary key default gen_random_uuid(),
  office_id          uuid not null references public.offices (id),
  ready_research_id  uuid not null references public.ready_research (id) on delete restrict,
  profile_id         uuid not null references public.profiles (id) on delete cascade,
  invoice_id         uuid unique references public.invoices (id) on delete restrict,
  price_paid         numeric(14, 2) not null default 0 check (price_paid >= 0),
  created_at         timestamptz not null default now(),
  unique (ready_research_id, profile_id)
);
create index ready_research_purchases_profile_idx on public.ready_research_purchases (profile_id, created_at desc);
create index ready_research_purchases_office_idx on public.ready_research_purchases (office_id);

-- Invoices: a self-service purchase invoice points at the item.
alter table public.invoices
  add column if not exists ready_research_id uuid references public.ready_research (id) on delete restrict;
alter table public.invoices add constraint invoices_ready_research_shape
  check (ready_research_id is null
         or (profile_id is not null and order_id is null and subscription_plan_id is null));
create index if not exists invoices_ready_research_idx on public.invoices (ready_research_id);
-- At most one open invoice per student and item.
create unique index if not exists invoices_one_open_ready_research_idx
  on public.invoices (profile_id, ready_research_id)
  where ready_research_id is not null and status in ('issued', 'partially_paid');

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.ready_research enable row level security;
alter table public.ready_research_purchases enable row level security;

grant select on public.ready_research to anon;
grant select, insert, update, delete on public.ready_research to authenticated;
grant select on public.ready_research_purchases to authenticated;
grant all on public.ready_research, public.ready_research_purchases to service_role;

create policy ready_research_select on public.ready_research for select to anon, authenticated
  using (is_published
         or (office_id = (select private.current_office_id()) and (select private.has_permission('services.read'))));
create policy ready_research_write on public.ready_research for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('services.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('services.manage')));

-- Purchases are written only by the payment trigger (SECURITY DEFINER).
create policy ready_research_purchases_select on public.ready_research_purchases for select to authenticated
  using (profile_id = (select auth.uid())
         or (office_id = (select private.current_office_id())
             and ((select private.has_permission('services.manage')) or (select private.has_permission('finance.read')))));

do $$
begin
  execute 'create trigger ready_research_audit after insert or update or delete on public.ready_research
             for each row execute function private.audit_row_change()';
  execute 'create trigger ready_research_purchases_audit after insert or update or delete on public.ready_research_purchases
             for each row execute function private.audit_row_change()';
end;
$$;

-- ---------------------------------------------------------------------------
-- Full payment → permanent purchase + notification.
-- ---------------------------------------------------------------------------
create or replace function private.invoices_ready_research_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if new.ready_research_id is not null and new.status = 'paid' and old.status <> 'paid' then
    insert into public.ready_research_purchases (office_id, ready_research_id, profile_id, invoice_id, price_paid)
    values (new.office_id, new.ready_research_id, new.profile_id, new.id, new.total)
    on conflict (ready_research_id, profile_id) do nothing;
    select title into v_title from public.ready_research where id = new.ready_research_id;
    perform private.notify(new.profile_id, 'ready_research.purchased', coalesce(v_title, ''), '/portal/ready-research',
                           jsonb_build_object('title', coalesce(v_title, '')));
  end if;
  return null;
end;
$$;
create trigger invoices_ready_research_paid after update on public.invoices
for each row execute function private.invoices_ready_research_paid();

/**
 * Student buys a published item.
 *   already bought  → {kind: 'owned'}
 *   otherwise       → reuse the open invoice for this item or issue one: {kind: 'invoice', invoice_id}
 */
create or replace function public.portal_buy_ready_research(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_portal();
  v_office uuid;
  v_item public.ready_research%rowtype;
  v_inv uuid;
begin
  select office_id into v_office from public.profiles where id = v_uid;
  select * into v_item from public.ready_research where id = p_id and is_published and office_id = v_office;
  if not found then
    raise exception 'item not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.ready_research_purchases where ready_research_id = p_id and profile_id = v_uid) then
    return jsonb_build_object('kind', 'owned');
  end if;
  -- Serialise per student and item so a double click cannot issue two invoices.
  perform pg_advisory_xact_lock(hashtextextended('ready_research:' || v_uid::text || ':' || p_id::text, 0));
  select id into v_inv from public.invoices
   where profile_id = v_uid and ready_research_id = p_id and status in ('issued', 'partially_paid');
  if found then
    return jsonb_build_object('kind', 'invoice', 'invoice_id', v_inv);
  end if;
  insert into public.invoices (office_id, profile_id, subtotal, status, due_date, notes, ready_research_id, created_by)
  values (v_office, v_uid, v_item.price, 'issued', (now() at time zone 'Asia/Baghdad')::date + 7,
          'ready_research:' || left(v_item.title, 200), v_item.id, v_uid)
  returning id into v_inv;
  return jsonb_build_object('kind', 'invoice', 'invoice_id', v_inv);
end;
$$;
revoke all on function public.portal_buy_ready_research(uuid) from public, anon;
grant execute on function public.portal_buy_ready_research(uuid) to authenticated;

/** Transfer-receipt payment for the student's own open purchase invoice (staff confirm it). */
create or replace function public.portal_submit_ready_research_payment(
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
   where id = p_invoice_id and profile_id = v_uid and ready_research_id is not null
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
  values (v_inv.office_id, v_inv.id, v_uid, v_amount, p_method, 'other', 'pending',
          'receipt', nullif(btrim(p_reference), ''), p_idempotency_key, p_document_id, v_uid)
  returning id into v_id;

  perform private.notify_permission(v_inv.office_id, 'payments.confirm', 'payment.submitted', coalesce(v_inv.invoice_number, ''),
                                    '/admin/payments', jsonb_build_object('invoice_number', v_inv.invoice_number, 'amount', v_amount));
  return v_id;
end;
$$;
revoke all on function public.portal_submit_ready_research_payment(uuid, public.payment_method, text, uuid, text) from public, anon;
grant execute on function public.portal_submit_ready_research_payment(uuid, public.payment_method, text, uuid, text) to authenticated;

/**
 * The current file version of an item, for buyers and catalogue staff only. The
 * server signs a short-lived URL only after this returns a row.
 */
create or replace function public.ready_research_file(p_id uuid)
returns table (version_id uuid, storage_path text, file_name text, scan_status public.scan_status)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.storage_path, v.file_name, v.scan_status
    from public.ready_research r
    join public.documents d on d.id = r.document_id
    join public.document_versions v on v.document_id = d.id and v.version = d.current_version
   where r.id = p_id
     and auth.uid() is not null
     and (exists (select 1 from public.ready_research_purchases p
                   where p.ready_research_id = r.id and p.profile_id = auth.uid())
          or (r.office_id = private.current_office_id() and private.has_permission('services.manage')))
$$;
revoke all on function public.ready_research_file(uuid) from public, anon;
grant execute on function public.ready_research_file(uuid) to authenticated;
