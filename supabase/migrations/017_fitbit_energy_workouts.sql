-- Google Health phase 2: what you ate and burned, scale readings, and workouts Fitbit recorded.
--
-- health_day gains the day's energy (Google's total calories and active energy; the Fitbit food
-- log's kcal and macros, with kcal by meal as jsonb {"breakfast":420,"lunch":780,"dinner":750,
-- "snacks":190}) and the day's last scale reading. All nullable: Google sends nothing without a
-- food log or a scale.
--
-- fitbit_workout holds one row per workout Fitbit recorded (transport such as motorcycle rides
-- is dropped before it gets here). The id is derived from Google's data point name, so refetches
-- update the same row. `hidden` is yours: set from the app, never overwritten by a refetch.
--
-- Apply before deploying the app version that writes it: the app pulls every synced table, so
-- until this table exists sync stops with an error. Same conventions as 013 and 015.

alter table health_day
  add column if not exists calories_total numeric,
  add column if not exists calories_active numeric,
  add column if not exists calories_in numeric,
  add column if not exists protein_g numeric,
  add column if not exists carb_g numeric,
  add column if not exists fat_g numeric,
  add column if not exists meals jsonb,
  add column if not exists scale_weight_kg numeric,
  add column if not exists body_fat_pct numeric;

create table fitbit_workout (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  date text not null,
  start_time text not null,
  end_time text not null,
  exercise_type text not null,
  name text not null,
  active_min numeric,
  avg_hr integer,
  kcal numeric,
  steps integer,
  distance_m numeric,
  zone_light_min numeric,
  zone_moderate_min numeric,
  zone_vigorous_min numeric,
  zone_peak_min numeric,
  hidden boolean not null default false,
  source text not null,
  fetched_at timestamptz not null,
  primary key (user_id, id)
);

-- RLS, synced_at trigger and sync index, as in 004.
do $$
declare t text;
begin
  foreach t in array array['fitbit_workout'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_all on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format(
      'create trigger %I before insert or update on %I for each row execute function set_synced_at()',
      t || '_synced_at', t);
    execute format('create index %I on %I (user_id, synced_at)', t || '_synced_idx', t);
    insert into purge_tables values (t) on conflict do nothing;
  end loop;
end $$;
