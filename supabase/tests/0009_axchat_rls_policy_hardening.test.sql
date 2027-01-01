begin;

create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  raw_app_meta_data,
  raw_user_meta_data
) values
  (
    '90000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'rls-a@example.test',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"username":"rls_a","display_name":"RLS A"}'::jsonb
  ),
  (
    '90000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'rls-b@example.test',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"username":"rls_b","display_name":"RLS B"}'::jsonb
  ),
  (
    '90000000-0000-4000-8000-000000000003',
    'authenticated',
    'authenticated',
    'rls-c@example.test',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"username":"rls_c","display_name":"RLS C"}'::jsonb
  );

insert into public.conversations (id, type, created_by)
values
  ('90000000-0000-4000-8000-000000000011', 'direct', '90000000-0000-4000-8000-000000000001'),
  ('90000000-0000-4000-8000-000000000012', 'direct', '90000000-0000-4000-8000-000000000002');

insert into public.conversation_members (conversation_id, user_id)
values
  ('90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000001'),
  ('90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000002'),
  ('90000000-0000-4000-8000-000000000012', '90000000-0000-4000-8000-000000000002'),
  ('90000000-0000-4000-8000-000000000012', '90000000-0000-4000-8000-000000000003');

insert into public.messages (id, conversation_id, sender_id, body)
values
  ('90000000-0000-4000-8000-000000000021', '90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000001', 'editable'),
  ('90000000-0000-4000-8000-000000000022', '90000000-0000-4000-8000-000000000012', '90000000-0000-4000-8000-000000000002', 'private'),
  ('90000000-0000-4000-8000-000000000023', '90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000002', 'conversation member');

insert into public.statuses (id, user_id, media_type, media_path, privacy)
values (
  '90000000-0000-4000-8000-000000000031',
  '90000000-0000-4000-8000-000000000002',
  'image',
  '90000000-0000-4000-8000-000000000002/status-private.webp',
  'contacts'
), (
  '90000000-0000-4000-8000-000000000032',
  '90000000-0000-4000-8000-000000000002',
  'text',
  null,
  'everyone'
);

insert into storage.objects (bucket_id, name, owner_id, metadata)
values (
  'statuses',
  '90000000-0000-4000-8000-000000000002/status-private.webp',
  '90000000-0000-4000-8000-000000000002',
  '{}'::jsonb
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select lives_ok(
  $$ update public.messages
     set body = 'edited', edited_at = now()
     where id = '90000000-0000-4000-8000-000000000021' $$,
  'sender can edit their own message in a conversation they belong to'
);

with changed as (
  update public.messages
  set body = 'unauthorized'
  where id = '90000000-0000-4000-8000-000000000023'
  returning id
)
select is(
  (select count(*) from changed),
  0::bigint,
  'conversation member cannot edit another sender message'
);

select lives_ok(
  $$ insert into public.attachments
     (message_id, uploader_id, storage_bucket, storage_path, file_name, mime_type, size_bytes)
     values (
       '90000000-0000-4000-8000-000000000021',
       '90000000-0000-4000-8000-000000000001',
       'media',
       '90000000-0000-4000-8000-000000000001/valid',
       'valid.txt',
       'text/plain',
       1
     ) $$,
  'sender can attach metadata to their own message'
);

select lives_ok(
  $$ insert into public.message_receipts (message_id, user_id, status)
     values (
       '90000000-0000-4000-8000-000000000023',
       '90000000-0000-4000-8000-000000000001',
       'read'
     ) $$,
  'conversation member can create a receipt for a conversation message'
);

select lives_ok(
  $$ insert into public.message_reactions (message_id, user_id, emoji)
     values (
       '90000000-0000-4000-8000-000000000023',
       '90000000-0000-4000-8000-000000000001',
       '👍'
     ) $$,
  'conversation member can react to a conversation message'
);

select lives_ok(
  $$ insert into public.status_views (status_id, viewer_id)
     values (
       '90000000-0000-4000-8000-000000000032',
       '90000000-0000-4000-8000-000000000001'
     ) $$,
  'viewer can record a view for a status visible to them'
);

select throws_ok(
  $$ update public.messages
     set conversation_id = '90000000-0000-4000-8000-000000000012'
     where id = '90000000-0000-4000-8000-000000000021' $$,
  '42501',
  'message conversation cannot be changed'
);

select throws_ok(
  $$ insert into public.attachments
     (message_id, uploader_id, storage_bucket, storage_path, file_name, mime_type, size_bytes)
     values (
       '90000000-0000-4000-8000-000000000022',
       '90000000-0000-4000-8000-000000000001',
       'media',
       '90000000-0000-4000-8000-000000000001/forged',
       'forged.txt',
       'text/plain',
       1
     ) $$,
  '42501',
  'attachment cannot be linked to a message outside the uploader conversation'
);

select throws_ok(
  $$ insert into public.message_receipts (message_id, user_id, status)
     values (
       '90000000-0000-4000-8000-000000000022',
       '90000000-0000-4000-8000-000000000001',
       'read'
     ) $$,
  '42501',
  'receipt cannot be created for a message outside the reader conversation'
);

select throws_ok(
  $$ insert into public.message_reactions (message_id, user_id, emoji)
     values (
       '90000000-0000-4000-8000-000000000022',
       '90000000-0000-4000-8000-000000000001',
       '👍'
     ) $$,
  '42501',
  'reaction cannot be created for a message outside the reactor conversation'
);

select throws_ok(
  $$ insert into public.status_views (status_id, viewer_id)
     values (
       '90000000-0000-4000-8000-000000000031',
       '90000000-0000-4000-8000-000000000001'
     ) $$,
  '42501',
  'private status cannot be marked viewed by a non-contact'
);

select lives_ok(
  $$ insert into public.statuses
     (id, user_id, media_type, media_path, privacy)
     values (
       '90000000-0000-4000-8000-000000000033',
       '90000000-0000-4000-8000-000000000001',
       'image',
       '90000000-0000-4000-8000-000000000002/status-private.webp',
       'everyone'
     ) $$,
  'a user can create their own status row'
);

select is(
  (
    select count(*)
    from storage.objects
    where bucket_id = 'statuses'
      and name = '90000000-0000-4000-8000-000000000002/status-private.webp'
  ),
  0::bigint,
  'private status media is hidden from non-contacts even when its path is known'
);

reset role;
select * from finish();
rollback;
