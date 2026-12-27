-- =============================================================================
-- AXChat (com.axchat.app) — Stability & Everyday WhatsApp Features
-- Migration: 0007_axchat_stability_and_whatsapp_polish.sql
-- =============================================================================
-- Additive migration preserving all existing data and tables (0001-0006).
-- Zero payment tables or features.
-- Adds:
--   - Per-user pinned chats (`conversation_members.is_pinned`)
--   - `toggle_chat_pin`, `mark_conversation_unread`, `get_my_starred_messages`
--   - Extra composite index for fast pagination & realtime lookup
-- =============================================================================

alter table public.conversation_members
  add column if not exists is_pinned boolean not null default false;

create index if not exists idx_messages_conv_id_desc
  on public.messages (conversation_id, created_at desc, id desc);

create or replace function public.toggle_chat_pin(p_conversation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_new boolean;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  update public.conversation_members
    set is_pinned = not is_pinned
    where conversation_id = p_conversation_id and user_id = v_uid
    returning is_pinned into v_new;
  return coalesce(v_new, false);
end;
$$;
grant execute on function public.toggle_chat_pin(uuid) to authenticated;

create or replace function public.mark_conversation_unread(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  update public.conversation_members
    set unread_count = greatest(1, unread_count)
    where conversation_id = p_conversation_id and user_id = v_uid;
end;
$$;
grant execute on function public.mark_conversation_unread(uuid) to authenticated;

create or replace function public.get_my_starred_messages()
returns table (
  message_id uuid,
  conversation_id uuid,
  conversation_title text,
  sender_name text,
  body text,
  message_type text,
  created_at timestamptz,
  starred_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  return query
  select
    m.id,
    m.conversation_id,
    coalesce(
      nullif(trim(c.title), ''),
      (
        select coalesce(nullif(trim(ct.nickname), ''), p2.display_name, '@' || p2.username)
        from public.conversation_members cm2
        join public.profiles p2 on p2.id = cm2.user_id
        left join public.contacts ct on ct.owner_id = v_uid and ct.contact_id = cm2.user_id
        where cm2.conversation_id = c.id and cm2.user_id <> v_uid
        limit 1
      ),
      'Chat'
    ) as conversation_title,
    coalesce(
      (select nullif(trim(ct.nickname), '') from public.contacts ct where ct.owner_id = v_uid and ct.contact_id = m.sender_id),
      p.display_name,
      '@' || p.username,
      'User'
    ) as sender_name,
    coalesce(m.body, m.message_type) as body,
    m.message_type,
    m.created_at,
    mb.created_at as starred_at
  from public.message_bookmarks mb
  join public.messages m on m.id = mb.message_id
  join public.conversations c on c.id = m.conversation_id
  left join public.profiles p on p.id = m.sender_id
  where mb.user_id = v_uid
    and m.deleted_at is null
    and public.is_conversation_member(m.conversation_id)
  order by mb.created_at desc
  limit 100;
end;
$$;
grant execute on function public.get_my_starred_messages() to authenticated;
