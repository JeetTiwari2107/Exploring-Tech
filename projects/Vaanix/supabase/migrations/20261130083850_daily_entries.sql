-- Narrow, typed fields keep the API from accepting arbitrary beneficiary payloads.
create table if not exists public.daily_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  centre_open boolean not null,
  attendance integer not null check (attendance between 0 and 500),
  meal_served boolean not null,
  thr_count integer not null check (thr_count between 0 and 100),
  activity text not null check (activity in ('Pre-school education', 'Personal hygiene session', 'No additional activity reported')),
  child_name text not null check (child_name in ('Meena', 'Ravi', 'Sita', 'Arjun', 'Lakshmi', 'Kiran', 'Pooja', 'Imran', 'Anita', 'Gopal', 'Meenu', 'Deepak')),
  weight_kg numeric(5,2) check (weight_kg between 0 and 500),
  height_cm numeric(5,2) check (height_cm between 20 and 250),
  constraint daily_entries_growth_value check (weight_kg is not null or height_cm is not null)
);

create index if not exists daily_entries_user_created_idx
  on public.daily_entries (user_id, created_at desc);

alter table public.daily_entries enable row level security;
alter table public.daily_entries force row level security;

revoke all on public.daily_entries from anon, authenticated;
grant select, insert, delete on public.daily_entries to authenticated;

drop policy if exists "Users read their own Boliye entries" on public.daily_entries;
create policy "Users read their own Boliye entries"
  on public.daily_entries for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert their own Boliye entries" on public.daily_entries;
create policy "Users insert their own Boliye entries"
  on public.daily_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own Boliye entries" on public.daily_entries;
create policy "Users delete their own Boliye entries"
  on public.daily_entries for delete to authenticated
  using ((select auth.uid()) = user_id);
