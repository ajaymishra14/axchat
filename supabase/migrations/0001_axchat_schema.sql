-- =============================================================================
-- AXChat (com.axchat.app) — Initial PostgreSQL Schema & Security Policies
-- Migration: 0001_axchat_schema.sql
-- =============================================================================
-- Covers all 20 core tables:
--   users, profiles, conversations, conversation_members, messages,
--   message_receipts, message_reactions, contacts, connection_requests,
--   groups, group_members, attachments, calls, call_participants,
--   statuses, status_views, notifications, blocked_users, reports,
--   user_sessions
-- Plus private account settings (recovery email, privacy prefs) isolated
-- from public discovery.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Utility: updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. users (application-level account record linked 1:1 with auth.users)
--    Passwords are stored and hashed exclusively by Supabase Auth (bcrypt).
-- -----------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'pending_deletion')),
  recovery_email text,
  two_factor_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_username_format check (username ~ '^[a-z0-9_]{3,24}$')
);

create unique index if not exists idx_users_username_lower on public.users (lower(username));

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. profiles (public discovery fields + privacy visibility controls)
--    Never stores emails, passwords, phone numbers, or session tokens.
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references public.users(id) on delete cascade,
  username text not null,
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 280),
  is_online boolean not null default false,
  last_seen_at timestamptz not null default now(),
  last_seen_visibility text not null default 'everyone'
    check (last_seen_visibility in ('everyone', 'contacts', 'nobody')),
  online_visibility text not null default 'everyone'
    check (online_visibility in ('everyone', 'contacts', 'nobody')),
  avatar_visibility text not null default 'everyone'
    check (avatar_visibility in ('everyone', 'contacts', 'nobody')),
  read_receipts_enabled boolean not null default true,
  allow_connection_requests boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$')
);

create unique index if not exists idx_profiles_username_lower on public.profiles (lower(username));
create index if not exists idx_profiles_display_name on public.profiles (lower(display_name));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Keep username synchronized from users -> profiles
create or replace function public.sync_profile_username()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.username is distinct from old.username then
    update public.profiles
      set username = new.username, updated_at = now()
      where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_users_sync_username on public.users;
create trigger trg_users_sync_username
  after update of username on public.users
  for each row execute function public.sync_profile_username();

-- -----------------------------------------------------------------------------
-- 3. conversations (direct, group, community)
-- -----------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('direct', 'group', 'community')),
  title text,
  avatar_url text,
  created_by uuid references public.users(id) on delete set null,
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_last_message on public.conversations (last_message_at desc nulls last);

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. conversation_members
-- -----------------------------------------------------------------------------
create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  muted_until timestamptz,
  archived boolean not null default false,
  last_read_message_id uuid,
  unread_count integer not null default 0 check (unread_count >= 0),
  joined_at timestamptz not null default now(),
  unique (conversation_id, user_id)
);

create index if not exists idx_conv_members_user on public.conversation_members (user_id, conversation_id);
create index if not exists idx_conv_members_conv on public.conversation_members (conversation_id);

-- -----------------------------------------------------------------------------
-- 5. messages
-- -----------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  reply_to_id uuid references public.messages(id) on delete set null,
  forwarded_from_id uuid references public.messages(id) on delete set null,
  message_type text not null default 'text'
    check (message_type in ('text', 'image', 'video', 'audio', 'voice', 'document', 'system', 'call')),
  body text check (body is null or char_length(body) <= 8000),
  metadata jsonb not null default '{}'::jsonb,
  is_pinned boolean not null default false,
  is_starred boolean not null default false,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_sender on public.messages (sender_id);
create index if not exists idx_messages_pinned on public.messages (conversation_id) where is_pinned = true;

-- -----------------------------------------------------------------------------
-- 6. message_receipts
-- -----------------------------------------------------------------------------
create table if not exists public.message_receipts (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  status text not null check (status in ('delivered', 'read')),
  updated_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index if not exists idx_receipts_message on public.message_receipts (message_id);
create index if not exists idx_receipts_user on public.message_receipts (user_id);

-- -----------------------------------------------------------------------------
-- 7. message_reactions
-- -----------------------------------------------------------------------------
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists idx_reactions_message on public.message_reactions (message_id);

-- -----------------------------------------------------------------------------
-- 8. contacts
-- -----------------------------------------------------------------------------
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  contact_id uuid not null references public.users(id) on delete cascade,
  nickname text check (nickname is null or char_length(nickname) <= 60),
  created_at timestamptz not null default now(),
  check (owner_id <> contact_id),
  unique (owner_id, contact_id)
);

create index if not exists idx_contacts_owner on public.contacts (owner_id);

-- -----------------------------------------------------------------------------
-- 9. connection_requests
-- -----------------------------------------------------------------------------
create table if not exists public.connection_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.users(id) on delete cascade,
  receiver_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> receiver_id),
  unique (sender_id, receiver_id)
);

create index if not exists idx_conn_req_receiver on public.connection_requests (receiver_id, status);
create index if not exists idx_conn_req_sender on public.connection_requests (sender_id, status);

-- -----------------------------------------------------------------------------
-- 10. groups
-- -----------------------------------------------------------------------------
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references public.conversations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  avatar_url text,
  invite_code text unique default encode(gen_random_bytes(8), 'hex'),
  is_community boolean not null default false,
  only_admins_can_send boolean not null default false,
  only_admins_can_edit boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_groups_updated_at on public.groups;
create trigger trg_groups_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 11. group_members
-- -----------------------------------------------------------------------------
create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists idx_group_members_user on public.group_members (user_id);

-- -----------------------------------------------------------------------------
-- 12. attachments
-- -----------------------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  uploader_id uuid not null references public.users(id) on delete cascade,
  storage_bucket text not null default 'media',
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 104857600),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_attachments_message on public.attachments (message_id);

-- -----------------------------------------------------------------------------
-- 13. calls
-- -----------------------------------------------------------------------------
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  initiator_id uuid not null references public.users(id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  status text not null default 'ringing'
    check (status in ('ringing', 'active', 'ended', 'missed', 'rejected')),
  started_at timestamptz not null default now(),
  connected_at timestamptz,
  ended_at timestamptz
);

create index if not exists idx_calls_conv on public.calls (conversation_id, started_at desc);

-- -----------------------------------------------------------------------------
-- 14. call_participants
-- -----------------------------------------------------------------------------
create table if not exists public.call_participants (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'invited'
    check (status in ('invited', 'joined', 'declined', 'left', 'missed')),
  joined_at timestamptz,
  left_at timestamptz,
  unique (call_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 15. statuses (24-hour expiring stories)
-- -----------------------------------------------------------------------------
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  media_type text not null check (media_type in ('text', 'image', 'video')),
  caption text check (caption is null or char_length(caption) <= 500),
  media_path text,
  background_color text not null default '#0D9488',
  privacy text not null default 'contacts'
    check (privacy in ('everyone', 'contacts', 'custom')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_statuses_user_expires on public.statuses (user_id, expires_at desc);

-- -----------------------------------------------------------------------------
-- 16. status_views
-- -----------------------------------------------------------------------------
create table if not exists public.status_views (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id uuid not null references public.users(id) on delete cascade,
  reaction text check (reaction is null or char_length(reaction) <= 16),
  viewed_at timestamptz not null default now(),
  unique (status_id, viewer_id)
);

-- -----------------------------------------------------------------------------
-- 17. notifications
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null
    check (type in ('message', 'call', 'missed_call', 'group_invite', 'mention', 'connection_request', 'status', 'system')),
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created on public.notifications (user_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- 18. blocked_users
-- -----------------------------------------------------------------------------
create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (blocker_id <> blocked_id),
  unique (blocker_id, blocked_id)
);

create index if not exists idx_blocked_blocker on public.blocked_users (blocker_id);

-- -----------------------------------------------------------------------------
-- 19. reports
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users(id) on delete cascade,
  reported_user_id uuid references public.users(id) on delete set null,
  reported_message_id uuid references public.messages(id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'impersonation', 'illegal_content', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 20. user_sessions (device session tracking & remote logout)
-- -----------------------------------------------------------------------------
create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  session_key text not null,
  device_name text not null default 'Web Browser',
  platform text not null default 'web',
  user_agent text not null default '',
  last_active_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, session_key)
);

create index if not exists idx_user_sessions_user on public.user_sessions (user_id, last_active_at desc);

-- =============================================================================
-- Helper Functions & Triggers
-- =============================================================================

-- Automatically create users + profiles rows when a Supabase Auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_display_name text;
  v_recovery_email text;
begin
  v_username := lower(trim(coalesce(new.raw_user_meta_data->>'username', '')));
  if v_username !~ '^[a-z0-9_]{3,24}$' then
    v_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 10);
  end if;

  v_display_name := trim(coalesce(new.raw_user_meta_data->>'display_name', v_username));
  if char_length(v_display_name) = 0 then
    v_display_name := v_username;
  end if;

  v_recovery_email := nullif(lower(trim(coalesce(new.raw_user_meta_data->>'recovery_email', ''))), '');

  insert into public.users (id, username, recovery_email)
  values (new.id, v_username, v_recovery_email)
  on conflict (id) do nothing;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, left(v_display_name, 60))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Check if a username is available before registration (returns boolean only).
create or replace function public.is_username_available(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(coalesce(p_username, '')));
begin
  if v_clean !~ '^[a-z0-9_]{3,24}$' then
    return false;
  end if;
  return not exists (
    select 1 from public.users where lower(username) = v_clean
  );
end;
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- Privacy-safe user discovery (never exposes email, recovery_email, or private data).
create or replace function public.search_users(p_query text, p_limit integer default 20)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  bio text,
  is_online boolean,
  last_seen_at timestamptz,
  allow_connection_requests boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_q text := lower(trim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 50));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_q) < 2 then
    return;
  end if;

  return query
  select
    p.id,
    p.username,
    p.display_name,
    case
      when p.avatar_visibility = 'everyone' then p.avatar_url
      when p.avatar_visibility = 'contacts' and exists (
        select 1 from public.contacts c where c.owner_id = p.id and c.contact_id = v_uid
      ) then p.avatar_url
      else null
    end as avatar_url,
    p.bio,
    case
      when p.online_visibility = 'everyone' then p.is_online
      when p.online_visibility = 'contacts' and exists (
        select 1 from public.contacts c where c.owner_id = p.id and c.contact_id = v_uid
      ) then p.is_online
      else false
    end as is_online,
    case
      when p.last_seen_visibility = 'everyone' then p.last_seen_at
      when p.last_seen_visibility = 'contacts' and exists (
        select 1 from public.contacts c where c.owner_id = p.id and c.contact_id = v_uid
      ) then p.last_seen_at
      else null
    end as last_seen_at,
    p.allow_connection_requests
  from public.profiles p
  where p.id <> v_uid
    and (
      lower(p.username) like '%' || v_q || '%'
      or lower(p.display_name) like '%' || v_q || '%'
    )
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = v_uid and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = v_uid)
    )
  order by
    case when lower(p.username) = v_q then 0
         when lower(p.username) like v_q || '%' then 1
         else 2
    end,
    p.username asc
  limit v_limit;
end;
$$;

grant execute on function public.search_users(text, integer) to authenticated;

-- Register or refresh an active device session for the current user.
create or replace function public.touch_session(
  p_session_key text,
  p_device_name text default 'Web Browser',
  p_platform text default 'web',
  p_user_agent text default ''
)
returns public.user_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_sessions;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_sessions (user_id, session_key, device_name, platform, user_agent, last_active_at, revoked_at)
  values (
    v_uid,
    left(p_session_key, 128),
    left(coalesce(nullif(trim(p_device_name), ''), 'Web Browser'), 80),
    left(coalesce(nullif(trim(p_platform), ''), 'web'), 40),
    left(coalesce(p_user_agent, ''), 240),
    now(),
    null
  )
  on conflict (user_id, session_key) do update set
    device_name = excluded.device_name,
    platform = excluded.platform,
    user_agent = excluded.user_agent,
    last_active_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.touch_session(text, text, text, text) to authenticated;

-- Self-service account deletion (cascades across public schema).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from auth.users where id = v_uid;
end;
$$;

grant execute on function public.delete_my_account() to authenticated;

-- Check conversation membership safely without recursive RLS issues.
create or replace function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id = auth.uid()
  );
$$;

grant execute on function public.is_conversation_member(uuid) to authenticated;

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.users enable row level security;
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_receipts enable row level security;
alter table public.message_reactions enable row level security;
alter table public.contacts enable row level security;
alter table public.connection_requests enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.attachments enable row level security;
alter table public.calls enable row level security;
alter table public.call_participants enable row level security;
alter table public.statuses enable row level security;
alter table public.status_views enable row level security;
alter table public.notifications enable row level security;
alter table public.blocked_users enable row level security;
alter table public.reports enable row level security;
alter table public.user_sessions enable row level security;

-- users: users can only read/update their own private account row
create policy "users_select_own" on public.users
  for select using (auth.uid() = id);
create policy "users_update_own" on public.users
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- profiles: authenticated users can read own profile; discovery uses search_users() RPC
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_select_contacts" on public.profiles
  for select using (
    exists (
      select 1 from public.contacts c
      where c.owner_id = auth.uid() and c.contact_id = profiles.id
    )
    or exists (
      select 1 from public.connection_requests r
      where (r.sender_id = auth.uid() and r.receiver_id = profiles.id)
         or (r.receiver_id = auth.uid() and r.sender_id = profiles.id)
    )
  );
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- conversations
create policy "conversations_select_member" on public.conversations
  for select using (public.is_conversation_member(id));
create policy "conversations_insert_auth" on public.conversations
  for insert with check (auth.uid() = created_by);
create policy "conversations_update_admin" on public.conversations
  for update using (
    exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'admin')
    )
  );

-- conversation_members
create policy "conv_members_select_member" on public.conversation_members
  for select using (public.is_conversation_member(conversation_id));
create policy "conv_members_insert_self_or_admin" on public.conversation_members
  for insert with check (
    auth.uid() = user_id
    or exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversation_members.conversation_id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'admin')
    )
  );
create policy "conv_members_update_self" on public.conversation_members
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "conv_members_delete_self_or_admin" on public.conversation_members
  for delete using (
    auth.uid() = user_id
    or exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversation_members.conversation_id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'admin')
    )
  );

-- messages
create policy "messages_select_member" on public.messages
  for select using (public.is_conversation_member(conversation_id));
create policy "messages_insert_member" on public.messages
  for insert with check (
    auth.uid() = sender_id and public.is_conversation_member(conversation_id)
  );
create policy "messages_update_sender" on public.messages
  for update using (auth.uid() = sender_id) with check (auth.uid() = sender_id);

-- message_receipts
create policy "receipts_select_member" on public.message_receipts
  for select using (
    exists (
      select 1 from public.messages m
      where m.id = message_receipts.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
create policy "receipts_upsert_self" on public.message_receipts
  for insert with check (auth.uid() = user_id);
create policy "receipts_update_self" on public.message_receipts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- message_reactions
create policy "reactions_select_member" on public.message_reactions
  for select using (
    exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
create policy "reactions_insert_self" on public.message_reactions
  for insert with check (auth.uid() = user_id);
create policy "reactions_delete_self" on public.message_reactions
  for delete using (auth.uid() = user_id);

-- contacts
create policy "contacts_select_own" on public.contacts
  for select using (auth.uid() = owner_id);
create policy "contacts_insert_own" on public.contacts
  for insert with check (auth.uid() = owner_id);
create policy "contacts_update_own" on public.contacts
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "contacts_delete_own" on public.contacts
  for delete using (auth.uid() = owner_id);

-- connection_requests
create policy "conn_req_select_party" on public.connection_requests
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "conn_req_insert_sender" on public.connection_requests
  for insert with check (
    auth.uid() = sender_id
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = sender_id and b.blocked_id = receiver_id)
         or (b.blocker_id = receiver_id and b.blocked_id = sender_id)
    )
  );
create policy "conn_req_update_party" on public.connection_requests
  for update using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "conn_req_delete_party" on public.connection_requests
  for delete using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- groups & group_members
create policy "groups_select_member" on public.groups
  for select using (public.is_conversation_member(conversation_id));
create policy "groups_insert_auth" on public.groups
  for insert with check (auth.uid() = created_by);
create policy "groups_update_admin" on public.groups
  for update using (
    exists (
      select 1 from public.group_members gm
      where gm.group_id = groups.id
        and gm.user_id = auth.uid()
        and gm.role in ('owner', 'admin')
    )
  );

create policy "group_members_select_member" on public.group_members
  for select using (
    exists (
      select 1 from public.groups g
      where g.id = group_members.group_id
        and public.is_conversation_member(g.conversation_id)
    )
  );
create policy "group_members_manage_admin" on public.group_members
  for all using (
    auth.uid() = user_id
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = group_members.group_id
        and gm.user_id = auth.uid()
        and gm.role in ('owner', 'admin')
    )
  );

-- attachments
create policy "attachments_select_member" on public.attachments
  for select using (
    exists (
      select 1 from public.messages m
      where m.id = attachments.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
create policy "attachments_insert_uploader" on public.attachments
  for insert with check (auth.uid() = uploader_id);

-- calls & call_participants
create policy "calls_select_member" on public.calls
  for select using (public.is_conversation_member(conversation_id));
create policy "calls_insert_member" on public.calls
  for insert with check (
    auth.uid() = initiator_id and public.is_conversation_member(conversation_id)
  );
create policy "calls_update_member" on public.calls
  for update using (public.is_conversation_member(conversation_id));

create policy "call_participants_select_member" on public.call_participants
  for select using (
    exists (
      select 1 from public.calls c
      where c.id = call_participants.call_id
        and public.is_conversation_member(c.conversation_id)
    )
  );
create policy "call_participants_upsert_self" on public.call_participants
  for insert with check (auth.uid() = user_id);
create policy "call_participants_update_self" on public.call_participants
  for update using (auth.uid() = user_id);

-- statuses & status_views
create policy "statuses_select_visible" on public.statuses
  for select using (
    expires_at > now()
    and (
      user_id = auth.uid()
      or privacy = 'everyone'
      or (
        privacy = 'contacts' and exists (
          select 1 from public.contacts c
          where c.owner_id = statuses.user_id and c.contact_id = auth.uid()
        )
      )
    )
  );
create policy "statuses_insert_own" on public.statuses
  for insert with check (auth.uid() = user_id);
create policy "statuses_delete_own" on public.statuses
  for delete using (auth.uid() = user_id);

create policy "status_views_select_owner_or_viewer" on public.status_views
  for select using (
    viewer_id = auth.uid()
    or exists (
      select 1 from public.statuses s
      where s.id = status_views.status_id and s.user_id = auth.uid()
    )
  );
create policy "status_views_insert_self" on public.status_views
  for insert with check (auth.uid() = viewer_id);

-- notifications
create policy "notifications_select_own" on public.notifications
  for select using (auth.uid() = user_id);
create policy "notifications_update_own" on public.notifications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notifications_delete_own" on public.notifications
  for delete using (auth.uid() = user_id);

-- blocked_users
create policy "blocked_select_own" on public.blocked_users
  for select using (auth.uid() = blocker_id);
create policy "blocked_insert_own" on public.blocked_users
  for insert with check (auth.uid() = blocker_id);
create policy "blocked_delete_own" on public.blocked_users
  for delete using (auth.uid() = blocker_id);

-- reports
create policy "reports_insert_own" on public.reports
  for insert with check (auth.uid() = reporter_id);
create policy "reports_select_own" on public.reports
  for select using (auth.uid() = reporter_id);

-- user_sessions
create policy "sessions_select_own" on public.user_sessions
  for select using (auth.uid() = user_id);
create policy "sessions_update_own" on public.user_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "sessions_delete_own" on public.user_sessions
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- Storage Buckets (avatars, media, statuses)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('media', 'media', false, 52428800, null),
  ('statuses', 'statuses', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;

-- Avatars: public read, owner write/delete under `<uid>/...`
create policy "avatars_public_read" on storage.objects
  for select using (bucket_id = 'avatars');
create policy "avatars_owner_insert" on storage.objects
  for insert with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "avatars_owner_update" on storage.objects
  for update using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "avatars_owner_delete" on storage.objects
  for delete using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Media & Statuses: authenticated read/upload scoped to owner folder initially
create policy "media_owner_manage" on storage.objects
  for all using (
    bucket_id in ('media', 'statuses')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('media', 'statuses')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
