-- =============================================================================
-- AXChat (com.axchat.app) — High-Traffic Scalability, Indexes & Rate Limiting
-- Migration: 0008_axchat_traffic_and_scale.sql
-- =============================================================================
-- Additive migration preserving all existing data and tables (0001-0007).
-- Adds:
--   1. pg_trgm GIN indexes for fast substring username/display_name discovery
--   2. Partial & composite hot-path indexes (notifications, members, calls, messages)
--   3. Write-amplification fix in `mark_conversation_read`
--   4. Server-side sliding-window rate limiting on messages & connection_requests
--   5. `cleanup_expired_data()` maintenance function
-- =============================================================================

-- 1. Fast trigram substring search (scales %query% search to 100k+ users)
create extension if not exists pg_trgm;

create index if not exists idx_profiles_username_trgm
  on public.profiles using gin (lower(username) gin_trgm_ops);
create index if not exists idx_profiles_display_name_trgm
  on public.profiles using gin (lower(display_name) gin_trgm_ops);
create index if not exists idx_channels_name_trgm
  on public.channels using gin (lower(name) gin_trgm_ops);

-- 2. Partial & composite hot-path indexes
create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, created_at desc)
  where is_read = false;

create index if not exists idx_conv_members_user_state
  on public.conversation_members (user_id, archived, is_pinned);

create index if not exists idx_calls_initiator_started
  on public.calls (initiator_id, started_at desc);

create index if not exists idx_messages_active_conv_created
  on public.messages (conversation_id, created_at desc)
  where deleted_at is null;

create index if not exists idx_receipts_msg_user_status
  on public.message_receipts (message_id, user_id, status);

create index if not exists idx_device_links_expires
  on public.device_link_requests (expires_at);

-- 3. Reduce write amplification in mark_conversation_read
--    Only inserts/upgrades receipts that are not already marked 'read'.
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
      and user_id = v_uid
      and (unread_count > 0 or last_read_message_id is distinct from coalesce(p_last_message_id, last_read_message_id));

  select coalesce(read_receipts_enabled, true) into v_send_receipts
  from public.profiles where id = v_uid;

  if v_send_receipts then
    insert into public.message_receipts (message_id, user_id, status, updated_at)
    select m.id, v_uid, 'read', now()
    from public.messages m
    where m.conversation_id = p_conversation_id
      and m.sender_id <> v_uid
      and m.deleted_at is null
      and m.created_at > now() - interval '30 days'
      and not exists (
        select 1 from public.message_receipts r
        where r.message_id = m.id and r.user_id = v_uid and r.status = 'read'
      )
    on conflict (message_id, user_id) do update
      set status = 'read', updated_at = now()
      where public.message_receipts.status <> 'read';
  end if;
end;
$$;
grant execute on function public.mark_conversation_read(uuid, uuid) to authenticated;

-- 4. Server-side Rate Limiting (anti-spam / burst protection)
create table if not exists public.rate_limit_counters (
  user_id uuid not null references public.users(id) on delete cascade,
  action_key text not null,
  window_start timestamptz not null default now(),
  hit_count integer not null default 1,
  primary key (user_id, action_key)
);

alter table public.rate_limit_counters enable row level security;
revoke all on public.rate_limit_counters from anon, authenticated;

create or replace function public.check_rate_limit(
  p_user_id uuid,
  p_action_key text,
  p_max_hits integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.rate_limit_counters;
begin
  select * into v_row
  from public.rate_limit_counters
  where user_id = p_user_id and action_key = p_action_key
  for update;

  if not found or v_row.window_start + make_interval(secs => p_window_seconds) < now() then
    insert into public.rate_limit_counters (user_id, action_key, window_start, hit_count)
    values (p_user_id, p_action_key, now(), 1)
    on conflict (user_id, action_key) do update
      set window_start = now(), hit_count = 1;
    return true;
  end if;

  if v_row.hit_count >= p_max_hits then
    return false;
  end if;

  update public.rate_limit_counters
    set hit_count = hit_count + 1
    where user_id = p_user_id and action_key = p_action_key;
  return true;
end;
$$;

create or replace function public.enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.message_type = 'system' then return new; end if;
  -- Allow up to 30 messages per 10-second burst per user
  if not public.check_rate_limit(new.sender_id, 'send_message', 30, 10) then
    raise exception 'Rate limit exceeded: please slow down and try again in a few seconds.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_messages_rate_limit on public.messages;
create trigger trg_messages_rate_limit
  before insert on public.messages
  for each row execute function public.enforce_message_rate_limit();

create or replace function public.enforce_conn_req_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow up to 20 connection requests per hour per user
  if not public.check_rate_limit(new.sender_id, 'connection_request', 20, 3600) then
    raise exception 'Rate limit exceeded: too many connection requests sent recently.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_conn_req_rate_limit on public.connection_requests;
create trigger trg_conn_req_rate_limit
  before insert on public.connection_requests
  for each row execute function public.enforce_conn_req_rate_limit();

-- 5. Maintenance cleanup function (for scheduled cron / manual housekeeping)
create or replace function public.cleanup_expired_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msgs integer := 0;
  v_links integer := 0;
  v_notifs integer := 0;
begin
  delete from public.messages where expires_at is not null and expires_at < now();
  get diagnostics v_msgs = row_count;

  delete from public.device_link_requests where expires_at < now();
  get diagnostics v_links = row_count;

  delete from public.notifications where is_read = true and created_at < now() - interval '30 days';
  get diagnostics v_notifs = row_count;

  return jsonb_build_object(
    'expired_messages_deleted', v_msgs,
    'expired_device_links_deleted', v_links,
    'old_notifications_deleted', v_notifs
  );
end;
$$;
revoke all on function public.cleanup_expired_data() from anon, authenticated;
