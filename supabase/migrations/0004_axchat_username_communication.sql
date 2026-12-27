-- =============================================================================
-- AXChat (com.axchat.app) — Username Communication & Self-Service Rename
-- Migration: 0004_axchat_username_communication.sql
-- =============================================================================
-- Adds safe self-service `change_username` RPC so users can update their unique
-- @username while preserving account ID, conversations, messages, and contacts.
-- `public.sync_profile_username` trigger (from 0001) keeps `profiles.username`
-- automatically synchronized.
-- =============================================================================

create or replace function public.change_username(p_new_username text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := lower(trim(coalesce(p_new_username, '')));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3-24 characters using lowercase letters, numbers, or underscores';
  end if;

  if exists (
    select 1 from public.users
    where lower(username) = v_clean and id <> v_uid
  ) then
    raise exception 'Username @% is already taken', v_clean;
  end if;

  update public.users
    set username = v_clean, updated_at = now()
    where id = v_uid;

  return v_clean;
end;
$$;

grant execute on function public.change_username(text) to authenticated;

-- Exact username lookup for deep links (/chats?u=<username>)
create or replace function public.find_user_by_username(p_username text)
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
  v_clean text := lower(trim(regexp_replace(coalesce(p_username, ''), '^@', '')));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean !~ '^[a-z0-9_]{3,24}$' then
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
  where lower(p.username) = v_clean
    and p.id <> v_uid
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = v_uid and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = v_uid)
    )
  limit 1;
end;
$$;

grant execute on function public.find_user_by_username(text) to authenticated;
