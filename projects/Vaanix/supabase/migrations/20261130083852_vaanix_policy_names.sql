-- Rename policy labels without changing their ownership checks or grants.
drop policy if exists "Users read their own Boliye entries" on public.daily_entries;
drop policy if exists "Vaanix users read their own entries" on public.daily_entries;
create policy "Vaanix users read their own entries"
  on public.daily_entries for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert their own Boliye entries" on public.daily_entries;
drop policy if exists "Vaanix users insert their own entries" on public.daily_entries;
create policy "Vaanix users insert their own entries"
  on public.daily_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own Boliye entries" on public.daily_entries;
drop policy if exists "Vaanix users delete their own entries" on public.daily_entries;
create policy "Vaanix users delete their own entries"
  on public.daily_entries for delete to authenticated
  using ((select auth.uid()) = user_id);
