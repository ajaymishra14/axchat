-- =============================================================================
-- AXChat (com.axchat.app) — Security Hardening Migration
-- Migration: 0003_axchat_security_hardening.sql
-- =============================================================================
-- Fixes a permission scope issue discovered during the production security audit:
--   In 0002, `messages_update_pin_member` allowed any conversation member to
--   UPDATE any column on another member's message row. This migration removes
--   that broad policy and replaces it with a tightly scoped RPC that updates
--   only `is_pinned` for verified conversation members.
-- =============================================================================

drop policy if exists "messages_update_pin_member" on public.messages;

create or replace function public.toggle_message_pin(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
  v_new_state boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select conversation_id into v_conv_id
  from public.messages
  where id = p_message_id and deleted_at is null;

  if v_conv_id is null then
    raise exception 'Message not found';
  end if;

  if not public.is_conversation_member(v_conv_id) then
    raise exception 'Not authorized to pin messages in this conversation';
  end if;

  update public.messages
    set is_pinned = not is_pinned
    where id = p_message_id
    returning is_pinned into v_new_state;

  return v_new_state;
end;
$$;

grant execute on function public.toggle_message_pin(uuid) to authenticated;

-- Ensure anon role cannot directly access private tables
revoke all on public.users from anon;
revoke all on public.profiles from anon;
revoke all on public.conversations from anon;
revoke all on public.conversation_members from anon;
revoke all on public.messages from anon;
revoke all on public.message_receipts from anon;
revoke all on public.message_reactions from anon;
revoke all on public.message_bookmarks from anon;
revoke all on public.message_drafts from anon;
revoke all on public.contacts from anon;
revoke all on public.connection_requests from anon;
revoke all on public.groups from anon;
revoke all on public.group_members from anon;
revoke all on public.attachments from anon;
revoke all on public.calls from anon;
revoke all on public.call_participants from anon;
revoke all on public.statuses from anon;
revoke all on public.status_views from anon;
revoke all on public.notifications from anon;
revoke all on public.blocked_users from anon;
revoke all on public.reports from anon;
revoke all on public.user_sessions from anon;
revoke all on public.polls from anon;
revoke all on public.poll_options from anon;
revoke all on public.poll_votes from anon;
