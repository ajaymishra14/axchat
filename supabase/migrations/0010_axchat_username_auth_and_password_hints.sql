-- Additive username-first auth support and private, optional password hints.
-- Passwords remain exclusively managed and hashed by Supabase Auth.

create table if not exists public.user_password_hints (
  user_id uuid primary key references public.users(id) on delete cascade,
  hint_1 text check (hint_1 is null or char_length(trim(hint_1)) between 1 and 160),
  hint_2 text check (hint_2 is null or char_length(trim(hint_2)) between 1 and 160),
  hint_3 text check (hint_3 is null or char_length(trim(hint_3)) between 1 and 160),
  updated_at timestamptz not null default now(),
  check (hint_1 is not null or hint_2 is not null or hint_3 is not null)
);

alter table public.user_password_hints enable row level security;
revoke all on public.user_password_hints from public, anon;
grant select, insert, update, delete on public.user_password_hints to authenticated;

drop policy if exists "password_hints_select_own" on public.user_password_hints;
create policy "password_hints_select_own" on public.user_password_hints
  for select using (auth.uid() = user_id);

drop policy if exists "password_hints_insert_own" on public.user_password_hints;
create policy "password_hints_insert_own" on public.user_password_hints
  for insert with check (auth.uid() = user_id);

drop policy if exists "password_hints_update_own" on public.user_password_hints;
create policy "password_hints_update_own" on public.user_password_hints
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "password_hints_delete_own" on public.user_password_hints;
create policy "password_hints_delete_own" on public.user_password_hints
  for delete using (auth.uid() = user_id);

drop trigger if exists trg_password_hints_updated_at on public.user_password_hints;
create trigger trg_password_hints_updated_at
  before update on public.user_password_hints
  for each row execute function public.set_updated_at();

-- Persistent counters for the public username-auth Edge Function. Only the
-- service role may access these keyed digests; raw IPs and passwords are not stored.
create table if not exists public.auth_surface_rate_limits (
  action_key text not null check (action_key in ('signup', 'signin', 'hints', 'availability')),
  scope text not null check (scope in ('username', 'client')),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempts integer not null default 1 check (attempts > 0),
  primary key (action_key, scope, subject_hash)
);

alter table public.auth_surface_rate_limits enable row level security;
revoke all on public.auth_surface_rate_limits from public, anon, authenticated;
grant all on public.auth_surface_rate_limits to service_role;
create index if not exists idx_auth_surface_rate_limits_window
  on public.auth_surface_rate_limits (window_started_at);

create or replace function public.consume_auth_surface_rate_limit(
  p_action_key text,
  p_username_hash text,
  p_client_hash text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval;
  v_username_limit integer;
  v_client_limit integer;
  v_username_attempts integer;
  v_client_attempts integer;
begin
  if p_action_key not in ('signup', 'signin', 'hints', 'availability')
     or p_username_hash !~ '^[0-9a-f]{64}$'
     or p_client_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  if p_action_key = 'hints' then
    v_window := interval '1 hour';
    v_username_limit := 5;
    v_client_limit := 40;
  elsif p_action_key = 'availability' then
    v_window := interval '15 minutes';
    v_username_limit := 20;
    v_client_limit := 60;
  elsif p_action_key = 'signup' then
    v_window := interval '15 minutes';
    v_username_limit := 5;
    v_client_limit := 10;
  else
    v_window := interval '15 minutes';
    v_username_limit := 10;
    v_client_limit := 40;
  end if;

  -- Consume the client budget first so random usernames cannot create unlimited rows.
  insert into public.auth_surface_rate_limits as limits
    (action_key, scope, subject_hash, window_started_at, attempts)
  values (p_action_key, 'client', p_client_hash, v_now, 1)
  on conflict (action_key, scope, subject_hash) do update
    set window_started_at = case
          when limits.window_started_at + v_window <= v_now then v_now
          else limits.window_started_at
        end,
        attempts = case
          when limits.window_started_at + v_window <= v_now then 1
          else least(limits.attempts + 1, v_client_limit + 1)
        end
  returning attempts into v_client_attempts;

  if v_client_attempts > v_client_limit then
    return false;
  end if;

  insert into public.auth_surface_rate_limits as limits
    (action_key, scope, subject_hash, window_started_at, attempts)
  values (p_action_key, 'username', p_username_hash, v_now, 1)
  on conflict (action_key, scope, subject_hash) do update
    set window_started_at = case
          when limits.window_started_at + v_window <= v_now then v_now
          else limits.window_started_at
        end,
        attempts = case
          when limits.window_started_at + v_window <= v_now then 1
          else least(limits.attempts + 1, v_username_limit + 1)
        end
  returning attempts into v_username_attempts;

  return v_username_attempts <= v_username_limit;
end;
$$;

revoke all on function public.consume_auth_surface_rate_limit(text, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_auth_surface_rate_limit(text, text, text)
  to service_role;

-- Username availability is now served by the rate-limited Edge Function.
revoke all on function public.is_username_available(text) from public, anon, authenticated;

create or replace function public.cleanup_auth_surface_rate_limits()
returns bigint
language sql
security definer
set search_path = pg_catalog, public
as $$
  with deleted as (
    delete from public.auth_surface_rate_limits
    where window_started_at < clock_timestamp() - interval '1 day'
    returning 1
  )
  select count(*)::bigint from deleted;
$$;

revoke all on function public.cleanup_auth_surface_rate_limits() from public, anon, authenticated;
grant execute on function public.cleanup_auth_surface_rate_limits() to service_role;
