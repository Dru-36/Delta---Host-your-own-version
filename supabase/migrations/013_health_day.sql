-- Milestone 3 (recovery, sleep and strain): one row of Google Health (Fitbit) data per local
-- date, the date the night ends on. Scores are computed on the phone and never stored.
--
-- Apply before deploying the app version that writes it: the app pulls every synced table, so
-- until this table exists sync stops with an error.
--
-- Same conventions as 001 and 004, keyed per user as in 006. sleep_start and sleep_end are text
-- so they keep the local clock time and its offset ("2026-01-02T06:30:00+01:00"); timestamptz
-- would turn them into UTC.

create table health_day (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  date text not null,
  sleep_start text,
  sleep_end text,
  sleep_minutes_asleep integer,
  sleep_minutes_awake integer,
  sleep_minutes_in_period integer,
  sleep_deep_minutes integer,
  sleep_light_minutes integer,
  sleep_rem_minutes integer,
  sleep_awake_minutes integer,
  sleep_efficiency_pct numeric,
  hrv_ms numeric,
  hrv_deep_ms numeric,
  resting_hr integer,
  breathing_rate numeric,
  spo2_pct numeric,
  skin_temp_c numeric,
  skin_temp_baseline_c numeric,
  skin_temp_sd_c numeric,
  zone_light_min numeric,
  zone_moderate_min numeric,
  zone_vigorous_min numeric,
  zone_peak_min numeric,
  steps integer,
  active_zone_minutes integer,
  vo2_max numeric,
  source text not null,
  fetched_at timestamptz not null,
  primary key (user_id, id),
  unique (user_id, date)
);

-- RLS, synced_at trigger and sync index, as in 004.
do $$
declare t text;
begin
  foreach t in array array['health_day'] loop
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
