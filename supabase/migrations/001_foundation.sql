-- Milestone 1: profile, workout tables and targets.
--
-- Every table carries id (client UUID), user_id, created_at, updated_at, deleted_at
-- and a server-assigned synced_at that the app pulls against.
--
-- No foreign keys between tables: the phone's database is the source of truth and enforces
-- references. A rejected push would block the outbox, so the server accepts rows in any order.
-- Reference columns are indexed instead.

create extension if not exists pg_cron;

-- synced_at is always the server's clock, whatever the client sent.
create or replace function set_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- Shared columns, RLS and the trigger for one table.
create or replace function setup_synced_table(t text) returns void
language plpgsql as $$
begin
  execute format('alter table %I enable row level security', t);
  execute format(
    'create policy owner_all on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  execute format(
    'create trigger %I before insert or update on %I for each row execute function set_synced_at()',
    t || '_synced_at', t);
  execute format('create index %I on %I (user_id, synced_at)', t || '_synced_idx', t);
end $$;

create table profile (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  sex text check (sex in ('male', 'female')),
  date_of_birth text,
  height_cm numeric,
  activity_level text check (activity_level in ('sedentary', 'light', 'moderate', 'very_active')),
  theme text not null default 'dark' check (theme in ('dark', 'light'))
);

create table exercise (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  name text not null,
  tracking_type text not null check (tracking_type in ('weight_reps', 'bodyweight', 'cardio')),
  primary_muscle text not null,
  secondary_muscles text[] not null default '{}',
  equipment text,
  is_custom boolean not null default false,
  archived boolean not null default false
);

create table routine (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  name text not null,
  weekdays smallint[] not null default '{}',
  sort_order integer not null default 0,
  archived boolean not null default false
);

create table routine_exercise (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  routine_id uuid not null,
  exercise_id uuid not null,
  sort_order integer not null default 0,
  superset_group integer,
  planned_sets jsonb not null default '[]'
);
create index routine_exercise_routine_idx on routine_exercise (routine_id);

create table workout_session (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  routine_id uuid,
  started_at timestamptz not null,
  finished_at timestamptz,
  note text
);

create table session_exercise (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  session_id uuid not null,
  exercise_id uuid not null,
  sort_order integer not null default 0,
  superset_group integer,
  note text
);
create index session_exercise_session_idx on session_exercise (session_id);
create index session_exercise_exercise_idx on session_exercise (exercise_id);

create table session_set (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  session_exercise_id uuid not null,
  set_number integer not null,
  set_type text not null default 'normal' check (set_type in ('normal', 'warmup', 'drop', 'failure')),
  weight_kg numeric,
  reps integer,
  duration_seconds integer,
  distance_km numeric,
  completed_at timestamptz
);
create index session_set_exercise_idx on session_set (session_exercise_id);

create table target (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  effective_date text not null,
  kcal integer not null,
  protein_g numeric not null,
  carb_g numeric not null,
  fat_g numeric not null,
  source text not null check (source in ('formula', 'adaptive', 'manual')),
  inputs jsonb
);

select setup_synced_table(t) from unnest(array[
  'profile', 'exercise', 'routine', 'routine_exercise',
  'workout_session', 'session_exercise', 'session_set', 'target'
]) as t;

-- Functions in public are callable over the API; don't leave the helper around.
drop function setup_synced_table(text);

-- Hard-delete rows soft-deleted more than 30 days ago, nightly at 03:00 UTC.
-- Later migrations add their tables to purge_tables.
create table purge_tables (name text primary key);
insert into purge_tables values
  ('profile'), ('exercise'), ('routine'), ('routine_exercise'),
  ('workout_session'), ('session_exercise'), ('session_set'), ('target');
alter table purge_tables enable row level security; -- no policies: not readable by the app

create or replace function purge_soft_deleted() returns void
language plpgsql security definer as $$
declare t text;
begin
  for t in select name from purge_tables loop
    execute format('delete from %I where deleted_at < now() - interval ''30 days''', t);
  end loop;
end $$;
revoke execute on function purge_soft_deleted() from public, anon, authenticated;

select cron.schedule('purge-soft-deleted', '0 3 * * *', 'select purge_soft_deleted()');
