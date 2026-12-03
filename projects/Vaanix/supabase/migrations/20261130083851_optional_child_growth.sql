-- Child growth measurements are not part of the daily work entry.
-- Keep existing values, but allow new entries without child measurements.
alter table public.daily_entries
  alter column child_name drop not null;

alter table public.daily_entries
  drop constraint if exists daily_entries_growth_value;
