-- =============================================================================
-- BAHITH | Support chat — customers talk to the office team directly
--   * one conversation per portal user (created on the first message)
--   * staff holding support.manage answer from the admin inbox
--   * messages are written only through public.support_send_message (no direct
--     inserts), which stamps the sender's side and name
--   * office contact channels: WhatsApp and Telegram join phone/email
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Permission
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description) values
  ('support.manage', 'support', 'Answer customer support chats');

insert into public.role_permissions (role_id, permission_code) values
  (1, 'support.manage'),  -- super_admin
  (2, 'support.manage');  -- office_manager

-- academic_specialist
insert into public.role_permissions (role_id, permission_code)
select 4, unnest(array['support.manage']);

-- employee
insert into public.role_permissions (role_id, permission_code)
select 5, unnest(array['support.manage']);

-- ---------------------------------------------------------------------------
-- Contact channels (public office settings, edited in admin settings)
-- ---------------------------------------------------------------------------
insert into public.settings (office_id, key, value, is_public)
select o.id, k, '""'::jsonb, true
  from public.offices o
 cross join unnest(array['office.whatsapp', 'office.telegram']) as k
on conflict (office_id, key) do nothing;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.support_conversations (
  id                    uuid primary key default gen_random_uuid(),
  office_id             uuid not null references public.offices (id),
  profile_id            uuid not null references public.profiles (id) on delete cascade,
  status                text not null default 'open' check (status in ('open', 'closed')),
  last_message_at       timestamptz not null default now(),
  last_message_preview  text not null default '' check (char_length(last_message_preview) <= 200),
  last_from_staff       boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (office_id, profile_id)
);
create index support_conversations_inbox_idx on public.support_conversations (office_id, last_message_at desc);
create index support_conversations_profile_id_fk_idx on public.support_conversations (profile_id);

create table public.support_messages (
  id               uuid primary key default gen_random_uuid(),
  office_id        uuid not null references public.offices (id),
  conversation_id  uuid not null references public.support_conversations (id) on delete cascade,
  sender_id        uuid references public.profiles (id) on delete set null,
  sender_name      text not null default '' check (char_length(sender_name) <= 200),
  from_staff       boolean not null,
  body             text not null check (char_length(btrim(body)) between 1 and 5000),
  read_at          timestamptz,
  created_at       timestamptz not null default now()
);
create index support_messages_conversation_idx on public.support_messages (conversation_id, created_at);
create index support_messages_unread_idx on public.support_messages (conversation_id) where read_at is null;
create index support_messages_office_id_fk_idx on public.support_messages (office_id);
create index support_messages_sender_id_fk_idx on public.support_messages (sender_id, created_at);

alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;

grant select on public.support_conversations, public.support_messages to authenticated;
grant all on public.support_conversations, public.support_messages to service_role;

-- The customer sees their own conversation; support staff see their office's.
create policy support_conversations_select on public.support_conversations for select to authenticated
  using (
    profile_id = (select auth.uid())
    or (office_id = (select private.current_office_id()) and (select private.has_permission('support.manage')))
  );
create policy support_messages_select on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_conversations c where c.id = conversation_id));
-- No insert/update/delete policies: writes go through the functions below.

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function private.support_can_reply(p_conv public.support_conversations)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_conv.office_id = private.current_office_id() and private.has_permission('support.manage')
$$;

/**
 * Send a support message.
 *   p_conversation_id null → the caller's own conversation (portal users; created on first use)
 *   otherwise              → the conversation's owner, or support staff of its office
 * Returns {id, conversation_id, created_at}.
 */
create or replace function public.support_send_message(p_body text, p_conversation_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := btrim(coalesce(p_body, ''));
  v_conv  public.support_conversations%rowtype;
  v_staff boolean;
  v_msg   public.support_messages%rowtype;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 5000 then
    raise exception 'message must be 1-5000 characters' using errcode = '22023';
  end if;

  if p_conversation_id is null then
    if not private.has_permission('portal.access') then
      raise exception 'portal access required' using errcode = '42501';
    end if;
    insert into public.support_conversations (office_id, profile_id)
    select p.office_id, p.id from public.profiles p where p.id = v_uid
    on conflict (office_id, profile_id) do update set updated_at = now()
    returning * into v_conv;
    v_staff := false;
  else
    select * into v_conv from public.support_conversations c where c.id = p_conversation_id for update;
    if not found then
      raise exception 'conversation not found' using errcode = '42501';
    end if;
    if v_conv.profile_id = v_uid then
      v_staff := false;
    elsif private.support_can_reply(v_conv) then
      v_staff := true;
    else
      raise exception 'conversation not found' using errcode = '42501';
    end if;
  end if;

  -- Flood guard (the server action rate-limits too).
  if (select count(*) from public.support_messages m
       where m.sender_id = v_uid and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too many messages' using errcode = '54000';
  end if;

  insert into public.support_messages (office_id, conversation_id, sender_id, sender_name, from_staff, body)
  values (v_conv.office_id, v_conv.id, v_uid,
          coalesce((select left(p.full_name, 200) from public.profiles p where p.id = v_uid), ''),
          v_staff, v_body)
  returning * into v_msg;

  update public.support_conversations c
     set last_message_at = v_msg.created_at,
         last_message_preview = left(regexp_replace(v_body, '\s+', ' ', 'g'), 200),
         last_from_staff = v_staff,
         status = 'open',
         updated_at = now()
   where c.id = v_conv.id;

  return jsonb_build_object('id', v_msg.id, 'conversation_id', v_conv.id, 'created_at', v_msg.created_at);
end;
$$;

/** Mark the other side's messages in a conversation as read (no-op if the caller cannot see it). */
create or replace function public.support_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.support_conversations%rowtype;
begin
  select * into v_conv from public.support_conversations c where c.id = p_conversation_id;
  if not found then
    return;
  end if;
  if v_conv.profile_id = auth.uid() then
    update public.support_messages m set read_at = now()
     where m.conversation_id = v_conv.id and m.read_at is null and m.from_staff;
  elsif private.support_can_reply(v_conv) then
    update public.support_messages m set read_at = now()
     where m.conversation_id = v_conv.id and m.read_at is null and not m.from_staff;
  end if;
end;
$$;

/** Staff: mark a conversation resolved (closed) or open again. A new customer message reopens it. */
create or replace function public.support_set_status(p_conversation_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.support_conversations%rowtype;
begin
  if p_status not in ('open', 'closed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select * into v_conv from public.support_conversations c where c.id = p_conversation_id for update;
  if not found or not private.support_can_reply(v_conv) then
    raise exception 'conversation not found' using errcode = '42501';
  end if;
  update public.support_conversations c set status = p_status, updated_at = now() where c.id = v_conv.id;
end;
$$;

/**
 * Unread badge.
 *   support staff → conversations of their office waiting on a reply (unread customer messages)
 *   portal users  → unread team messages in their own conversation
 */
create or replace function public.support_unread_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.has_permission('support.manage') then
      (select count(distinct m.conversation_id)::int
         from public.support_messages m
        where m.office_id = private.current_office_id() and m.read_at is null and not m.from_staff)
    else
      (select count(*)::int
         from public.support_messages m
         join public.support_conversations c on c.id = m.conversation_id
        where c.profile_id = auth.uid() and m.read_at is null and m.from_staff)
  end
$$;

revoke all on function private.support_can_reply(public.support_conversations),
  public.support_send_message(text, uuid), public.support_mark_read(uuid),
  public.support_set_status(uuid, text), public.support_unread_count() from public, anon;
grant execute on function private.support_can_reply(public.support_conversations),
  public.support_send_message(text, uuid), public.support_mark_read(uuid),
  public.support_set_status(uuid, text), public.support_unread_count() to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications: one per waiting side (no flood while earlier messages are unread)
-- ---------------------------------------------------------------------------
create or replace function private.support_messages_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if exists (select 1 from public.support_messages m
              where m.conversation_id = new.conversation_id and m.id <> new.id
                and m.from_staff = new.from_staff and m.read_at is null) then
    return null;
  end if;
  if new.from_staff then
    select c.profile_id into v_owner from public.support_conversations c where c.id = new.conversation_id;
    perform private.notify(v_owner, 'support.reply', '', '/portal/support', '{}'::jsonb);
  else
    perform private.notify_permission(new.office_id, 'support.manage', 'support.new', new.sender_name,
                                      '/admin/support/' || new.conversation_id,
                                      jsonb_build_object('name', new.sender_name), new.sender_id);
  end if;
  return null;
end;
$$;

create trigger support_messages_notify after insert on public.support_messages
for each row execute function private.support_messages_notify();

-- ---------------------------------------------------------------------------
-- Realtime (RLS applies to subscribers)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.support_messages, public.support_conversations;
  end if;
end;
$$;
