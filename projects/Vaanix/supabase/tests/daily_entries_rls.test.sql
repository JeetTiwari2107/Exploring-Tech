begin;
select plan(6);

insert into auth.users (id, aud, role, email)
values
  ('11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'worker-a@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'worker-b@example.test');

insert into public.daily_entries (user_id, centre_open, attendance, meal_served, thr_count, activity, child_name, weight_kg)
values
  ('11111111-1111-4111-8111-111111111111', true, 1, true, 1, 'No additional activity reported', 'Meena', 11.2),
  ('22222222-2222-4222-8222-222222222222', true, 2, true, 2, 'No additional activity reported', 'Ravi', 12.1);

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

select is((select count(*)::integer from public.daily_entries), 1, 'a worker reads only their own rows');
select lives_ok(
  $$insert into public.daily_entries (centre_open, attendance, meal_served, thr_count, activity, child_name, weight_kg) values (true, 3, true, 3, 'No additional activity reported', 'Sita', 10.2)$$,
  'a worker can insert a row owned by their signed-in account'
);
select throws_ok(
  $$insert into public.daily_entries (user_id, centre_open, attendance, meal_served, thr_count, activity, child_name, weight_kg) values ('22222222-2222-4222-8222-222222222222', true, 3, true, 3, 'No additional activity reported', 'Arjun', 14.2)$$,
  '42501', null, 'a worker cannot insert a row for another account'
);
select lives_ok(
  $$delete from public.daily_entries where user_id = '22222222-2222-4222-8222-222222222222'$$,
  'a worker cannot delete another account’s row'
);

reset role;
select is(
  (select count(*)::integer from public.daily_entries where user_id = '22222222-2222-4222-8222-222222222222'),
  1, 'another account’s row remains after the delete attempt'
);

set local role anon;
select throws_ok($$select count(*) from public.daily_entries$$, '42501', null, 'anonymous clients have no table grant');

reset role;
select * from finish();
rollback;
