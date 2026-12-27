-- =============================================================================
-- AXChat (com.axchat.app) — Media, Voice, Chat Management, Status & Channels
-- Migration: 0005_axchat_whatsapp_parity.sql
-- =============================================================================
-- Additive migration preserving all existing data and tables.
-- Zero payment tables or payment logic.
-- =============================================================================

-- Per-user chat preferences (mute, archive, wallpaper, cleared_at)
alter table public.conversation_members
  add column if not exists wallpaper text not null default 'default',
  add column if not exists cleared_at timestamptz;

-- Allow conversation members to read/upload media scoped under <conversation_id>/...
drop policy if exists "media_conv_select" on storage.objects;
create policy "media_conv_select" on storage.objects
  for select using (
    bucket_id = 'media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id::text = (storage.foldername(name))[1]
          and cm.user_id = auth.uid()
      )
    )
  );

drop policy if exists "media_conv_insert" on storage.objects;
create policy "media_conv_insert" on storage.objects
  for insert with check (
    bucket_id = 'media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id::text = (storage.foldername(name))[1]
          and cm.user_id = auth.uid()
      )
    )
  );

-- Allow authenticated users to view active status media (signed URLs)
drop policy if exists "statuses_auth_read" on storage.objects;
create policy "statuses_auth_read" on storage.objects
  for select using (
    bucket_id = 'statuses'
    and auth.uid() is not null
  );

-- Chat management RPCs
create or replace function public.toggle_chat_archive(p_conversation_id uuid)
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
    set archived = not archived
    where conversation_id = p_conversation_id and user_id = v_uid
    returning archived into v_new;
  return coalesce(v_new, false);
end;
$$;
grant execute on function public.toggle_chat_archive(uuid) to authenticated;

create or replace function public.set_chat_mute(p_conversation_id uuid, p_minutes integer)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_until timestamptz;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_minutes is null or p_minutes <= 0 then
    v_until := null;
  else
    v_until := now() + make_interval(mins => p_minutes);
  end if;
  update public.conversation_members
    set muted_until = v_until
    where conversation_id = p_conversation_id and user_id = v_uid;
  return v_until;
end;
$$;
grant execute on function public.set_chat_mute(uuid, integer) to authenticated;

create or replace function public.clear_chat_for_me(p_conversation_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  update public.conversation_members
    set cleared_at = v_now, unread_count = 0
    where conversation_id = p_conversation_id and user_id = v_uid;
  return v_now;
end;
$$;
grant execute on function public.clear_chat_for_me(uuid) to authenticated;

create or replace function public.update_chat_wallpaper(p_conversation_id uuid, p_wallpaper text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := coalesce(nullif(trim(p_wallpaper), ''), 'default');
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if v_clean not in ('default', 'teal', 'slate', 'sand', 'midnight') then
    v_clean := 'default';
  end if;
  update public.conversation_members
    set wallpaper = v_clean
    where conversation_id = p_conversation_id and user_id = v_uid;
  return v_clean;
end;
$$;
grant execute on function public.update_chat_wallpaper(uuid, text) to authenticated;

-- Allow profiles of status authors to be seen by authenticated users when status is visible
drop policy if exists "profiles_select_status_authors" on public.profiles;
create policy "profiles_select_status_authors" on public.profiles
  for select using (
    exists (
      select 1 from public.statuses s
      where s.user_id = profiles.id
        and s.expires_at > now()
        and (
          s.privacy = 'everyone'
          or (s.privacy = 'contacts' and exists (
            select 1 from public.contacts c where c.owner_id = s.user_id and c.contact_id = auth.uid()
          ))
        )
    )
  );

-- -----------------------------------------------------------------------------
-- Channels & Broadcasting (public broadcast channels)
-- -----------------------------------------------------------------------------
create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  avatar_url text,
  owner_id uuid not null references public.users(id) on delete cascade,
  is_public boolean not null default true,
  follower_count integer not null default 0 check (follower_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint channels_handle_format check (handle ~ '^[a-z0-9_]{3,32}$')
);
create unique index if not exists idx_channels_handle_lower on public.channels (lower(handle));

create table if not exists public.channel_followers (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'follower' check (role in ('owner', 'admin', 'follower')),
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (channel_id, user_id)
);

create table if not exists public.channel_posts (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  media_path text,
  media_type text check (media_type is null or media_type in ('image', 'video')),
  created_at timestamptz not null default now()
);
create index if not exists idx_channel_posts_channel on public.channel_posts (channel_id, created_at desc);

alter table public.channels enable row level security;
alter table public.channel_followers enable row level security;
alter table public.channel_posts enable row level security;

revoke all on public.channels from anon;
revoke all on public.channel_followers from anon;
revoke all on public.channel_posts from anon;

create policy "channels_select_visible" on public.channels
  for select using (
    is_public = true
    or owner_id = auth.uid()
    or exists (
      select 1 from public.channel_followers cf
      where cf.channel_id = channels.id and cf.user_id = auth.uid()
    )
  );
create policy "channels_insert_owner" on public.channels
  for insert with check (auth.uid() = owner_id);
create policy "channels_update_owner" on public.channels
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "channels_delete_owner" on public.channels
  for delete using (auth.uid() = owner_id);

create policy "channel_followers_select_auth" on public.channel_followers
  for select using (auth.uid() = user_id or exists (
    select 1 from public.channels ch where ch.id = channel_followers.channel_id and ch.owner_id = auth.uid()
  ));
create policy "channel_followers_insert_self" on public.channel_followers
  for insert with check (auth.uid() = user_id);
create policy "channel_followers_delete_self" on public.channel_followers
  for delete using (auth.uid() = user_id);

create policy "channel_posts_select_visible" on public.channel_posts
  for select using (
    exists (
      select 1 from public.channels ch
      where ch.id = channel_posts.channel_id
        and (
          ch.is_public = true
          or ch.owner_id = auth.uid()
          or exists (
            select 1 from public.channel_followers cf
            where cf.channel_id = ch.id and cf.user_id = auth.uid()
          )
        )
    )
  );
create policy "channel_posts_insert_admin" on public.channel_posts
  for insert with check (
    auth.uid() = author_id
    and exists (
      select 1 from public.channels ch
      where ch.id = channel_posts.channel_id and ch.owner_id = auth.uid()
    )
  );
create policy "channel_posts_delete_owner" on public.channel_posts
  for delete using (
    exists (
      select 1 from public.channels ch
      where ch.id = channel_posts.channel_id and ch.owner_id = auth.uid()
    )
  );

-- Keep follower_count synchronized
create or replace function public.sync_channel_follower_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.channels set follower_count = follower_count + 1 where id = new.channel_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.channels set follower_count = greatest(0, follower_count - 1) where id = old.channel_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_channel_followers_count on public.channel_followers;
create trigger trg_channel_followers_count
  after insert or delete on public.channel_followers
  for each row execute function public.sync_channel_follower_count();

-- Add statuses & channels to Realtime publication
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array['statuses', 'status_views', 'channels', 'channel_posts', 'attachments'] loop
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
