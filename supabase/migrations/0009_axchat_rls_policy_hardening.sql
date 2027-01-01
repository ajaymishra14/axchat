-- Tighten message identity and referenced-row authorization before the
-- messaging backend is migrated away from Supabase.

create or replace function public.prevent_message_identity_change()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.conversation_id is distinct from old.conversation_id
     or new.sender_id is distinct from old.sender_id then
    raise exception 'Message conversation and sender are immutable'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_message_identity_change on public.messages;
create trigger trg_prevent_message_identity_change
  before update of conversation_id, sender_id on public.messages
  for each row execute function public.prevent_message_identity_change();

-- Remove the legacy member-wide update policy; permissive policies combine
-- with OR and would otherwise bypass the sender-only rule below.
drop policy if exists "messages_update_pin_member" on public.messages;
drop policy if exists "messages_update_sender" on public.messages;
create policy "messages_update_sender" on public.messages
  for update
  using (
    auth.uid() = sender_id
    and public.is_conversation_member(conversation_id)
  )
  with check (
    auth.uid() = sender_id
    and public.is_conversation_member(conversation_id)
  );

-- Allow only the fields used by sender edit/delete flows; message identity,
-- conversation routing, and moderation state are not client-editable.
revoke update on table public.messages from authenticated;
grant update (body, metadata, edited_at, deleted_at)
  on table public.messages to authenticated;

drop policy if exists "attachments_insert_uploader" on public.attachments;
create policy "attachments_insert_uploader" on public.attachments
  for insert with check (
    auth.uid() = uploader_id
    and exists (
      select 1
      from public.messages m
      where m.id = attachments.message_id
        and m.sender_id = auth.uid()
        and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "receipts_upsert_self" on public.message_receipts;
create policy "receipts_upsert_self" on public.message_receipts
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_receipts.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "receipts_update_self" on public.message_receipts;
create policy "receipts_update_self" on public.message_receipts
  for update
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_receipts.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_receipts.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "reactions_insert_self" on public.message_reactions;
create policy "reactions_insert_self" on public.message_reactions
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_reactions.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "status_views_insert_self" on public.status_views;
create policy "status_views_insert_self" on public.status_views
  for insert with check (
    auth.uid() = viewer_id
    and exists (
      select 1
      from public.statuses s
      where s.id = status_views.status_id
    )
  );

-- Table-level status RLS already applies the audience and expiry rules to
-- this subquery, so knowing an object path alone no longer grants access.
drop policy if exists "statuses_auth_read" on storage.objects;
create policy "statuses_auth_read" on storage.objects
  for select using (
    bucket_id = 'statuses'
    and auth.uid() is not null
    and exists (
      select 1
      from public.statuses s
      where s.media_path = storage.objects.name
        and (storage.foldername(storage.objects.name))[1] = s.user_id::text
    )
  );
