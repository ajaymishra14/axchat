-- =============================================================================
-- AXChat (com.axchat.app) — Upgrade Migration: Advanced Messaging Engine
-- Migration: 0002_axchat_messaging_upgrade.sql
-- =============================================================================
-- Additive migration preserving all existing tables and user data from 0001.
-- Adds:
--   - Disappearing messages, theme_color, description on conversations
--   - expires_at, mentions on messages
--   - Per-user message_bookmarks (starred/saved messages)
--   - Live polls, poll_options, poll_votes
--   - Cross-device message_drafts
--   - RLS bugfix: allow conversation co-members to read public profiles
--   - Safe RPCs: get_or_create_direct_conversation, create_group_conversation,
--                mark_conversation_read
--   - Trigger to maintain conversations.last_message_* and unread_count
--   - Realtime publication entries
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Additive columns on existing tables
-- -----------------------------------------------------------------------------
alter table public.conversations
  add column if not exists description text not null default '' check (char_length(description) <= 500),
  add column if not exists disappearing_seconds integer check (disappearing_seconds is null or disappearing_seconds > 0),
  add column if not exists theme_color text not null default '#0D9488';

alter table public.messages
  add column if not exists expires_at timestamptz,
  add column if not exists mentions uuid[] not null default '{}'::uuid[];

create index if not exists idx_messages_expires_at on public.messages (expires_at) where expires_at is not null;

-- -----------------------------------------------------------------------------
-- 2. Per-user message bookmarks (replaces shared-only starring)
-- -----------------------------------------------------------------------------
create table if not exists public.message_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);

create index if not exists idx_bookmarks_user on public.message_bookmarks (user_id, created_at desc);

alter table public.message_bookmarks enable row level security;

create policy "bookmarks_select_own" on public.message_bookmarks
  for select using (auth.uid() = user_id);
create policy "bookmarks_insert_own" on public.message_bookmarks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.messages m
      where m.id = message_bookmarks.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
create policy "bookmarks_delete_own" on public.message_bookmarks
  for delete using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 3. Live In-Chat Polls
-- -----------------------------------------------------------------------------
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid unique references public.messages(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 240),
  allow_multiple boolean not null default false,
  closes_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_text text not null check (char_length(trim(option_text)) between 1 and 120),
  sort_order integer not null default 0
);

create index if not exists idx_poll_options_poll on public.poll_options (poll_id, sort_order);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, option_id, user_id)
);

create index if not exists idx_poll_votes_poll on public.poll_votes (poll_id);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

create policy "polls_select_member" on public.polls
  for select using (public.is_conversation_member(conversation_id));
create policy "polls_insert_member" on public.polls
  for insert with check (
    auth.uid() = creator_id and public.is_conversation_member(conversation_id)
  );

create policy "poll_options_select_member" on public.poll_options
  for select using (
    exists (
      select 1 from public.polls p
      where p.id = poll_options.poll_id
        and public.is_conversation_member(p.conversation_id)
    )
  );
create policy "poll_options_insert_creator" on public.poll_options
  for insert with check (
    exists (
      select 1 from public.polls p
      where p.id = poll_options.poll_id
        and p.creator_id = auth.uid()
    )
  );

create policy "poll_votes_select_member" on public.poll_votes
  for select using (
    exists (
      select 1 from public.polls p
      where p.id = poll_votes.poll_id
        and public.is_conversation_member(p.conversation_id)
    )
  );
create policy "poll_votes_insert_self" on public.poll_votes
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.polls p
      where p.id = poll_votes.poll_id
        and public.is_conversation_member(p.conversation_id)
    )
  );
create policy "poll_votes_delete_self" on public.poll_votes
  for delete using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4. Cross-device Drafts
-- -----------------------------------------------------------------------------
create table if not exists public.message_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 8000),
  reply_to_id uuid references public.messages(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (user_id, conversation_id)
);

alter table public.message_drafts enable row level security;

create policy "drafts_all_own" on public.message_drafts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 5. RLS Fix: allow conversation co-members to view each other's public profile
-- -----------------------------------------------------------------------------
drop policy if exists "profiles_select_comembers" on public.profiles;
create policy "profiles_select_comembers" on public.profiles
  for select using (
    exists (
      select 1
      from public.conversation_members cm1
      join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id
      where cm1.user_id = auth.uid()
        and cm2.user_id = profiles.id
    )
  );

-- Allow pinning messages by any conversation member (in addition to sender edits)
drop policy if exists "messages_update_pin_member" on public.messages;
create policy "messages_update_pin_member" on public.messages
  for update using (public.is_conversation_member(conversation_id))
  with check (public.is_conversation_member(conversation_id));

-- -----------------------------------------------------------------------------
-- 6. Trigger: keep conversations.last_message_* & unread_count synchronized
-- -----------------------------------------------------------------------------
create or replace function public.on_message_inserted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text;
  v_disappearing integer;
begin
  if new.deleted_at is not null then
    v_preview := 'Message deleted';
  elsif new.message_type = 'text' then
    v_preview := left(coalesce(nullif(trim(new.body), ''), 'Message'), 120);
  elsif new.message_type = 'image' then
    v_preview := 'Photo';
  elsif new.message_type = 'video' then
    v_preview := 'Video';
  elsif new.message_type in ('audio', 'voice') then
    v_preview := 'Voice message';
  elsif new.message_type = 'document' then
    v_preview := 'Document';
  else
    v_preview := left(coalesce(new.body, 'Message'), 120);
  end if;

  -- Apply conversation-level disappearing message timer when not explicitly set
  select disappearing_seconds into v_disappearing
  from public.conversations where id = new.conversation_id;

  if new.expires_at is null and v_disappearing is not null and v_disappearing > 0 then
    update public.messages
      set expires_at = new.created_at + make_interval(secs => v_disappearing)
      where id = new.id;
  end if;

  update public.conversations
    set last_message_at = new.created_at,
        last_message_preview = v_preview,
        updated_at = now()
    where id = new.conversation_id;

  update public.conversation_members
    set unread_count = unread_count + 1
    where conversation_id = new.conversation_id
      and user_id <> new.sender_id;

  return new;
end;
$$;

drop trigger if exists trg_messages_after_insert on public.messages;
create trigger trg_messages_after_insert
  after insert on public.messages
  for each row execute function public.on_message_inserted();

-- -----------------------------------------------------------------------------
-- 7. RPCs: Direct & Group Conversation Creation + Read Receipts
-- -----------------------------------------------------------------------------
create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_other_user_id is null or p_other_user_id = v_uid then
    raise exception 'Select another user to message';
  end if;

  if exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = v_uid and b.blocked_id = p_other_user_id)
       or (b.blocker_id = p_other_user_id and b.blocked_id = v_uid)
  ) then
    raise exception 'Cannot start a conversation with this user';
  end if;

  select c.id into v_conv_id
  from public.conversations c
  join public.conversation_members cm1 on cm1.conversation_id = c.id and cm1.user_id = v_uid
  join public.conversation_members cm2 on cm2.conversation_id = c.id and cm2.user_id = p_other_user_id
  where c.type = 'direct'
  limit 1;

  if v_conv_id is not null then
    return v_conv_id;
  end if;

  insert into public.conversations (type, created_by)
  values ('direct', v_uid)
  returning id into v_conv_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (v_conv_id, v_uid, 'member'),
    (v_conv_id, p_other_user_id, 'member')
  on conflict (conversation_id, user_id) do nothing;

  return v_conv_id;
end;
$$;

grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

create or replace function public.create_group_conversation(
  p_name text,
  p_description text default '',
  p_member_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
  v_group_id uuid;
  v_clean_name text := trim(coalesce(p_name, ''));
  v_member uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_clean_name) < 1 or char_length(v_clean_name) > 80 then
    raise exception 'Group name must be between 1 and 80 characters';
  end if;

  insert into public.conversations (type, title, description, created_by, last_message_at, last_message_preview)
  values ('group', v_clean_name, left(coalesce(trim(p_description), ''), 500), v_uid, now(), 'Group created')
  returning id into v_conv_id;

  insert into public.groups (conversation_id, name, description, created_by)
  values (v_conv_id, v_clean_name, left(coalesce(trim(p_description), ''), 500), v_uid)
  returning id into v_group_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conv_id, v_uid, 'owner')
  on conflict do nothing;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_uid, 'owner')
  on conflict do nothing;

  foreach v_member in array coalesce(p_member_ids, '{}'::uuid[]) loop
    if v_member <> v_uid then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (v_conv_id, v_member, 'member')
      on conflict do nothing;

      insert into public.group_members (group_id, user_id, role)
      values (v_group_id, v_member, 'member')
      on conflict do nothing;
    end if;
  end loop;

  insert into public.messages (conversation_id, sender_id, message_type, body)
  values (v_conv_id, v_uid, 'system', 'created the group "' || v_clean_name || '"');

  return v_conv_id;
end;
$$;

grant execute on function public.create_group_conversation(text, text, uuid[]) to authenticated;

create or replace function public.mark_conversation_read(
  p_conversation_id uuid,
  p_last_message_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_send_receipts boolean := true;
begin
  if v_uid is null or not public.is_conversation_member(p_conversation_id) then
    return;
  end if;

  update public.conversation_members
    set unread_count = 0,
        last_read_message_id = coalesce(p_last_message_id, last_read_message_id)
    where conversation_id = p_conversation_id
      and user_id = v_uid;

  select coalesce(read_receipts_enabled, true) into v_send_receipts
  from public.profiles where id = v_uid;

  if v_send_receipts then
    insert into public.message_receipts (message_id, user_id, status, updated_at)
    select m.id, v_uid, 'read', now()
    from public.messages m
    where m.conversation_id = p_conversation_id
      and m.sender_id <> v_uid
      and m.deleted_at is null
    on conflict (message_id, user_id) do update
      set status = 'read', updated_at = now()
      where public.message_receipts.status <> 'read';
  end if;
end;
$$;

grant execute on function public.mark_conversation_read(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Enable Supabase Realtime publication for messaging tables
-- -----------------------------------------------------------------------------
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'conversations',
    'conversation_members',
    'messages',
    'message_receipts',
    'message_reactions',
    'poll_votes',
    'connection_requests',
    'notifications'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end;
$$;
