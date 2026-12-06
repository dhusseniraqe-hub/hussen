-- =============================================================================
-- BAHITH | Support chat notifications: every message is reflected, nothing floods
--   * every message is reflected in the recipient's notifications, but each recipient
--     keeps at most ONE pending (unread) notification per conversation: the previous
--     pending one is replaced by a fresh one with the latest preview (notification
--     content itself is immutable — see private.notifications_guard)
--   * notification data carries conversation_id and a short preview
--   * opening the conversation marks its notifications read
-- =============================================================================

create index if not exists notifications_support_pending_idx
  on public.notifications (recipient_id, (data ->> 'conversation_id'))
  where read_at is null and type in ('support.new', 'support.reply');

create or replace function private.support_messages_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner   uuid;
  v_type    text := case when new.from_staff then 'support.reply' else 'support.new' end;
  v_link    text;
  v_data    jsonb;
begin
  select c.profile_id into v_owner from public.support_conversations c where c.id = new.conversation_id;
  v_link := case when new.from_staff then '/portal/support' else '/admin/support/' || new.conversation_id end;
  v_data := jsonb_build_object(
    'conversation_id', new.conversation_id,
    'name', new.sender_name,
    'preview', left(regexp_replace(new.body, '\s+', ' ', 'g'), 140)
  );

  -- replace the pending notification of this conversation (at most one unread each)
  delete from public.notifications n
   where n.type = v_type
     and n.read_at is null
     and n.data ->> 'conversation_id' = new.conversation_id::text;

  insert into public.notifications (office_id, recipient_id, type, title, link, data)
  select distinct p.office_id, p.id, v_type, left(coalesce(nullif(new.sender_name, ''), v_type), 300), v_link, v_data
    from public.profiles p
   where p.is_active
     and p.id is distinct from new.sender_id
     and (
       (new.from_staff and p.id = v_owner)
       or (not new.from_staff and p.office_id = new.office_id and exists (
             select 1 from public.user_roles ur
               join public.role_permissions rp on rp.role_id = ur.role_id and rp.permission_code = 'support.manage'
              where ur.user_id = p.id and ur.office_id = p.office_id))
     );
  return null;
end;
$$;

-- Opening a conversation marks its messages read; clear the matching notifications too.
create or replace function public.support_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.support_conversations%rowtype;
  v_type text;
begin
  select * into v_conv from public.support_conversations c where c.id = p_conversation_id;
  if not found then
    return;
  end if;
  if v_conv.profile_id = auth.uid() then
    update public.support_messages m set read_at = now()
     where m.conversation_id = v_conv.id and m.read_at is null and m.from_staff;
    v_type := 'support.reply';
  elsif private.support_can_reply(v_conv) then
    update public.support_messages m set read_at = now()
     where m.conversation_id = v_conv.id and m.read_at is null and not m.from_staff;
    v_type := 'support.new';
  else
    return;
  end if;
  update public.notifications n set read_at = now()
   where n.recipient_id = auth.uid() and n.type = v_type and n.read_at is null
     and n.data ->> 'conversation_id' = v_conv.id::text;
end;
$$;
