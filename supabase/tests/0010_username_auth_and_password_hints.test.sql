begin;

create extension if not exists pgtap with schema extensions;
select plan(8);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.user_password_hints'::regclass),
  'password hints have row-level security enabled'
);
select ok(
  not has_function_privilege('anon', 'public.consume_auth_surface_rate_limit(text,text,text)', 'EXECUTE'),
  'anonymous users cannot invoke the rate-limit RPC'
);
select ok(
  has_function_privilege('service_role', 'public.consume_auth_surface_rate_limit(text,text,text)', 'EXECUTE'),
  'the service role can invoke the rate-limit RPC'
);
select ok(
  not has_function_privilege('anon', 'public.is_username_available(text)', 'EXECUTE'),
  'anonymous users cannot bypass rate-limited username availability'
);
select ok(
  not has_function_privilege('authenticated', 'public.is_username_available(text)', 'EXECUTE'),
  'authenticated users cannot bypass rate-limited username availability'
);
select ok(
  not has_function_privilege('anon', 'public.cleanup_auth_surface_rate_limits()', 'EXECUTE'),
  'anonymous users cannot invoke rate-limit cleanup'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
) values
  (
    '91000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'hints-owner@example.test',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"username":"hints_owner","display_name":"Hints Owner"}'::jsonb
  ),
  (
    '91000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'hints-other@example.test',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"username":"hints_other","display_name":"Hints Other"}'::jsonb
  );

insert into public.user_password_hints (user_id, hint_1)
values ('91000000-0000-4000-8000-000000000002', 'Other account hint');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"91000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

insert into public.user_password_hints (user_id, hint_1)
values ('91000000-0000-4000-8000-000000000001', 'A private reminder');

select is(
  (select count(*) from public.user_password_hints)::bigint,
  1::bigint,
  'an authenticated user can read their own hints'
);
select throws_ok(
  $$ insert into public.user_password_hints (user_id, hint_1)
     values ('91000000-0000-4000-8000-000000000002', 'A forged hint') $$,
  '42501',
  'new row violates row-level security policy for table "user_password_hints"',
  'an authenticated user cannot add hints for another account'
);

reset role;
select * from finish();
rollback;
