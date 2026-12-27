-- =============================================================================
-- AXChat (com.axchat.app) — Remaining Non-Payment Features Migration
-- Migration: 0006_axchat_remaining_features.sql
-- =============================================================================
-- Additive migration preserving all existing data and tables (0001-0005).
-- ZERO payment tables, wallets, gateways, or transactions.
-- Adds:
--   - View-once media tracking (`messages.is_view_once`, `view_once_views`)
--   - Group / Community Events (`events`, `event_rsvps`)
--   - Collaborative Shared Notes (`shared_notes`)
--   - Channel post reactions (`channel_post_reactions`) + media column ready
--   - Device link requests (`device_link_requests`)
--   - Security & moderation RPCs (`ring_call`, `respond_call`, `leave_group`,
--     `add_group_member`, `remove_group_member`, `set_group_member_role`,
--     `join_by_invite_code`, `open_view_once_message`, `get_my_blocked_users`,
--     `get_my_storage_summary`, `universal_search`, `create_report`)
--   - Realtime publication entries
-- =============================================================================

-- 1. View-once media flag & per-user open tracking
alter table public.messages
  add column if not exists is_view_once boolean not null default false;

create table if not exists public.view_once_views (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  viewer_id uuid not null references public.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (message_id, viewer_id)
);

alter table public.view_once_views enable row level security;
revoke all on public.view_once_views from anon;

create policy "view_once_select_own_or_sender" on public.view_once_views
  for select using (
    viewer_id = auth.uid()
    or exists (
      select 1 from public.messages m
      where m.id = view_once_views.message_id and m.sender_id = auth.uid()
    )
  );

create or replace function public.open_view_once_message(p_message_id uuid)
returns table (
  already_viewed boolean,
  storage_bucket text,
  storage_path text,
  file_name text,
  mime_type text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
  v_sender_id uuid;
  v_is_vo boolean;
  v_already boolean := false;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;

  select m.conversation_id, m.sender_id, m.is_view_once
    into v_conv_id, v_sender_id, v_is_vo
  from public.messages m
  where m.id = p_message_id and m.deleted_at is null;

  if v_conv_id is null or not public.is_conversation_member(v_conv_id) then
    raise exception 'Message not accessible';
  end if;

  if not v_is_vo then
    raise exception 'Message is not view-once';
  end if;

  if v_uid <> v_sender_id then
    select exists (
      select 1 from public.view_once_views
      where message_id = p_message_id and viewer_id = v_uid
    ) into v_already;

    if v_already then
      return query select true, null::text, null::text, null::text, null::text;
      return;
    end if;

    insert into public.view_once_views (message_id, viewer_id)
    values (p_message_id, v_uid)
    on conflict (message_id, viewer_id) do nothing;
  end if;

  return query
  select false, a.storage_bucket, a.storage_path, a.file_name, a.mime_type
  from public.attachments a
  where a.message_id = p_message_id
  limit 1;
end;
$$;
grant execute on function public.open_view_once_message(uuid) to authenticated;

-- 2. Group & Community Events + RSVPs
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  location text not null default '' check (char_length(location) <= 200),
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_events_conv on public.events (conversation_id, starts_at asc);

create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  status text not null check (status in ('going', 'maybe', 'not_going')),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
revoke all on public.events from anon;
revoke all on public.event_rsvps from anon;

create policy "events_select_member" on public.events
  for select using (public.is_conversation_member(conversation_id));
create policy "events_insert_member" on public.events
  for insert with check (auth.uid() = creator_id and public.is_conversation_member(conversation_id));
create policy "events_delete_creator" on public.events
  for delete using (auth.uid() = creator_id);

create policy "event_rsvps_select_member" on public.event_rsvps
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_rsvps.event_id and public.is_conversation_member(e.conversation_id)
    )
  );
create policy "event_rsvps_insert_self" on public.event_rsvps
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.events e
      where e.id = event_rsvps.event_id and public.is_conversation_member(e.conversation_id)
    )
  );
create policy "event_rsvps_update_self" on public.event_rsvps
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "event_rsvps_delete_self" on public.event_rsvps
  for delete using (auth.uid() = user_id);

-- 3. Collaborative Shared Notes per conversation
create table if not exists public.shared_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references public.conversations(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 10000),
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.shared_notes enable row level security;
revoke all on public.shared_notes from anon;

create policy "shared_notes_member_all" on public.shared_notes
  for all using (public.is_conversation_member(conversation_id))
  with check (public.is_conversation_member(conversation_id));

-- 4. Channel Post Reactions
create table if not exists public.channel_post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.channel_posts(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, emoji)
);

alter table public.channel_post_reactions enable row level security;
revoke all on public.channel_post_reactions from anon;

create policy "channel_post_reactions_select_auth" on public.channel_post_reactions
  for select using (auth.uid() is not null);
create policy "channel_post_reactions_insert_self" on public.channel_post_reactions
  for insert with check (auth.uid() = user_id);
create policy "channel_post_reactions_delete_self" on public.channel_post_reactions
  for delete using (auth.uid() = user_id);

-- 5. Device Link Codes (short-lived 5-min tokens for linked devices)
create table if not exists public.device_link_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  link_code text not null unique,
  device_label text not null default 'Linked Device',
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.device_link_requests enable row level security;
revoke all on public.device_link_requests from anon;

create policy "device_link_select_own" on public.device_link_requests
  for select using (auth.uid() = user_id);
create policy "device_link_insert_own" on public.device_link_requests
  for insert with check (auth.uid() = user_id);
create policy "device_link_delete_own" on public.device_link_requests
  for delete using (auth.uid() = user_id);

-- 6. Real-time Call Ringing + Participants + Notifications RPCs
create or replace function public.ring_call(
  p_conversation_id uuid,
  p_call_type text default 'audio'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_call_id uuid;
  v_caller_name text;
  v_member record;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if not public.is_conversation_member(p_conversation_id) then
    raise exception 'Not a member of this conversation';
  end if;
  if p_call_type not in ('audio', 'video') then
    raise exception 'Invalid call type';
  end if;

  select coalesce(display_name, username) into v_caller_name
  from public.profiles where id = v_uid;

  insert into public.calls (conversation_id, initiator_id, call_type, status)
  values (p_conversation_id, v_uid, p_call_type, 'ringing')
  returning id into v_call_id;

  insert into public.call_participants (call_id, user_id, status, joined_at)
  values (v_call_id, v_uid, 'joined', now())
  on conflict (call_id, user_id) do nothing;

  for v_member in
    select user_id from public.conversation_members
    where conversation_id = p_conversation_id and user_id <> v_uid
  loop
    insert into public.call_participants (call_id, user_id, status)
    values (v_call_id, v_member.user_id, 'invited')
    on conflict (call_id, user_id) do nothing;

    insert into public.notifications (user_id, type, title, body, data)
    values (
      v_member.user_id,
      'call',
      'Incoming ' || p_call_type || ' call',
      coalesce(v_caller_name, 'Someone') || ' is calling you on AXChat',
      jsonb_build_object('call_id', v_call_id, 'conversation_id', p_conversation_id, 'call_type', p_call_type, 'caller_name', coalesce(v_caller_name, 'Someone'))
    );
  end loop;

  return v_call_id;
end;
$$;
grant execute on function public.ring_call(uuid, text) to authenticated;

create or replace function public.respond_call(p_call_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select conversation_id into v_conv_id from public.calls where id = p_call_id;
  if v_conv_id is null or not public.is_conversation_member(v_conv_id) then
    raise exception 'Call not accessible';
  end if;

  if p_action = 'accept' then
    update public.calls set status = 'active', connected_at = coalesce(connected_at, now()) where id = p_call_id;
    insert into public.call_participants (call_id, user_id, status, joined_at)
    values (p_call_id, v_uid, 'joined', now())
    on conflict (call_id, user_id) do update set status = 'joined', joined_at = now();
  elsif p_action = 'decline' then
    update public.call_participants set status = 'declined', left_at = now()
      where call_id = p_call_id and user_id = v_uid;
    update public.calls set status = 'rejected', ended_at = now()
      where id = p_call_id and status = 'ringing';
  elsif p_action = 'end' then
    update public.call_participants set status = 'left', left_at = now()
      where call_id = p_call_id and user_id = v_uid;
    update public.calls set status = 'ended', ended_at = coalesce(ended_at, now())
      where id = p_call_id;
  end if;
end;
$$;
grant execute on function public.respond_call(uuid, text) to authenticated;

-- 7. Trigger: notify other members on new message / mention / connection request
create or replace function public.notify_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_name text;
  v_member record;
  v_is_muted boolean;
begin
  if new.message_type = 'system' then return new; end if;

  select coalesce(display_name, username) into v_sender_name
  from public.profiles where id = new.sender_id;

  for v_member in
    select user_id, muted_until from public.conversation_members
    where conversation_id = new.conversation_id and user_id <> new.sender_id
  loop
    v_is_muted := (v_member.muted_until is not null and v_member.muted_until > now());
    if not v_is_muted then
      insert into public.notifications (user_id, type, title, body, data)
      values (
        v_member.user_id,
        'message',
        coalesce(v_sender_name, 'New message'),
        case
          when new.is_view_once then 'Sent a view-once media message'
          when new.message_type = 'voice' then 'Sent a voice message'
          when new.message_type = 'image' then 'Sent a photo'
          when new.message_type = 'video' then 'Sent a video'
          when new.message_type = 'document' then 'Sent a document'
          else left(coalesce(new.body, 'New message'), 100)
        end,
        jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id)
      );
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_message on public.messages;
create trigger trg_notify_on_message
  after insert on public.messages
  for each row execute function public.notify_on_message();

create or replace function public.notify_on_connection_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_name text;
begin
  select coalesce(display_name, username) into v_sender_name
  from public.profiles where id = new.sender_id;

  insert into public.notifications (user_id, type, title, body, data)
  values (
    new.receiver_id,
    'connection_request',
    'New connection request',
    coalesce(v_sender_name, 'Someone') || ' wants to connect with you on AXChat',
    jsonb_build_object('request_id', new.id, 'sender_id', new.sender_id)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_on_conn_req on public.connection_requests;
create trigger trg_notify_on_conn_req
  after insert on public.connection_requests
  for each row execute function public.notify_on_connection_request();

-- 8. Group & Community Management RPCs
create or replace function public.join_by_invite_code(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := trim(coalesce(p_invite_code, ''));
  v_group record;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select id, conversation_id, name into v_group
  from public.groups where invite_code = v_code limit 1;

  if v_group.id is null then
    raise exception 'Invalid or expired invite code';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_group.conversation_id, v_uid, 'member')
  on conflict (conversation_id, user_id) do nothing;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_uid, 'member')
  on conflict (group_id, user_id) do nothing;

  return v_group.conversation_id;
end;
$$;
grant execute on function public.join_by_invite_code(text) to authenticated;

create or replace function public.add_group_member(p_conversation_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_role text;
  v_group_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select role into v_my_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = v_uid;

  if v_my_role not in ('owner', 'admin') then
    raise exception 'Only group admins can add members';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (p_conversation_id, p_user_id, 'member')
  on conflict (conversation_id, user_id) do nothing;

  select id into v_group_id from public.groups where conversation_id = p_conversation_id;
  if v_group_id is not null then
    insert into public.group_members (group_id, user_id, role)
    values (v_group_id, p_user_id, 'member')
    on conflict (group_id, user_id) do nothing;
  end if;
end;
$$;
grant execute on function public.add_group_member(uuid, uuid) to authenticated;

create or replace function public.remove_group_member(p_conversation_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_role text;
  v_target_role text;
  v_group_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select role into v_my_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = v_uid;
  select role into v_target_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = p_user_id;

  if v_uid <> p_user_id then
    if v_my_role not in ('owner', 'admin') then
      raise exception 'Only group admins can remove members';
    end if;
    if v_target_role = 'owner' then
      raise exception 'Cannot remove the group owner';
    end if;
  end if;

  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = p_user_id;

  select id into v_group_id from public.groups where conversation_id = p_conversation_id;
  if v_group_id is not null then
    delete from public.group_members
    where group_id = v_group_id and user_id = p_user_id;
  end if;
end;
$$;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;

create or replace function public.set_group_member_role(
  p_conversation_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_role text;
  v_group_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_role not in ('admin', 'member') then
    raise exception 'Invalid role';
  end if;

  select role into v_my_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = v_uid;
  if v_my_role not in ('owner', 'admin') then
    raise exception 'Only group admins can change roles';
  end if;

  update public.conversation_members set role = p_role
  where conversation_id = p_conversation_id and user_id = p_user_id and role <> 'owner';

  select id into v_group_id from public.groups where conversation_id = p_conversation_id;
  if v_group_id is not null then
    update public.group_members set role = p_role
    where group_id = v_group_id and user_id = p_user_id and role <> 'owner';
  end if;
end;
$$;
grant execute on function public.set_group_member_role(uuid, uuid, text) to authenticated;

-- 9. Blocked Users List (so blocker can unblock safely) & Storage Summary
create or replace function public.get_my_blocked_users()
returns table (
  block_id uuid,
  blocked_id uuid,
  username text,
  display_name text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return query
  select b.id, b.blocked_id, p.username, p.display_name, b.created_at
  from public.blocked_users b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
end;
$$;
grant execute on function public.get_my_blocked_users() to authenticated;

create or replace function public.get_my_storage_summary()
returns table (
  messages_sent bigint,
  attachments_count bigint,
  attachments_bytes bigint,
  conversations_count bigint,
  statuses_count bigint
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
    (select count(*) from public.messages where sender_id = v_uid),
    (select count(*) from public.attachments where uploader_id = v_uid),
    (select coalesce(sum(size_bytes), 0)::bigint from public.attachments where uploader_id = v_uid),
    (select count(*) from public.conversation_members where user_id = v_uid),
    (select count(*) from public.statuses where user_id = v_uid);
end;
$$;
grant execute on function public.get_my_storage_summary() to authenticated;

-- 10. Universal Search (users, chats, messages, channels, communities)
create or replace function public.universal_search(p_query text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_q text := lower(trim(coalesce(p_query, '')));
  v_users jsonb;
  v_messages jsonb;
  v_channels jsonb;
  v_communities jsonb;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if char_length(v_q) < 2 then
    return jsonb_build_object('users', '[]'::jsonb, 'messages', '[]'::jsonb, 'channels', '[]'::jsonb, 'communities', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(row_to_json(u)), '[]'::jsonb) into v_users
  from (
    select id, username, display_name, avatar_url
    from public.profiles p
    where p.id <> v_uid
      and (lower(p.username) like '%' || v_q || '%' or lower(p.display_name) like '%' || v_q || '%')
      and not exists (
        select 1 from public.blocked_users b
        where (b.blocker_id = v_uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = v_uid)
      )
    limit 8
  ) u;

  select coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb) into v_messages
  from (
    select m.id, m.conversation_id, left(m.body, 120) as body, m.created_at
    from public.messages m
    where public.is_conversation_member(m.conversation_id)
      and m.deleted_at is null
      and lower(coalesce(m.body, '')) like '%' || v_q || '%'
    order by m.created_at desc
    limit 12
  ) m;

  select coalesce(jsonb_agg(row_to_json(ch)), '[]'::jsonb) into v_channels
  from (
    select id, handle, name, follower_count
    from public.channels
    where is_public = true
      and (lower(name) like '%' || v_q || '%' or lower(handle) like '%' || v_q || '%')
    limit 8
  ) ch;

  select coalesce(jsonb_agg(row_to_json(g)), '[]'::jsonb) into v_communities
  from (
    select g.id, g.conversation_id, g.name, g.description
    from public.groups g
    where g.is_community = true
      and public.is_conversation_member(g.conversation_id)
      and lower(g.name) like '%' || v_q || '%'
    limit 8
  ) g;

  return jsonb_build_object(
    'users', v_users,
    'messages', v_messages,
    'channels', v_channels,
    'communities', v_communities
  );
end;
$$;
grant execute on function public.universal_search(text) to authenticated;

-- 11. Export Account Backup (user's own data only)
create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select row_to_json(p) from public.profiles p where p.id = v_uid),
    'contacts', (select coalesce(jsonb_agg(row_to_json(c)), '[]'::jsonb) from public.contacts c where c.owner_id = v_uid),
    'conversations', (
      select coalesce(jsonb_agg(row_to_json(cv)), '[]'::jsonb)
      from public.conversations cv
      where public.is_conversation_member(cv.id)
    ),
    'messages_sent', (
      select coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb)
      from public.messages m where m.sender_id = v_uid and m.deleted_at is null
    )
  );
end;
$$;
grant execute on function public.export_my_data() to authenticated;

-- 12. Enable Realtime on new tables
do $$
declare v_tbl text;
begin
  foreach v_tbl in array array['calls', 'call_participants', 'events', 'event_rsvps', 'shared_notes', 'channel_post_reactions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end;
$$;
