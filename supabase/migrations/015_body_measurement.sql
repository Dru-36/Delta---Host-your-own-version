-- Milestone 4 (body measurements): one row per site per local date, in cm. Each site is optional,
-- so a day holds only the sites you measured. The id is derived from the date and site, so two
-- devices never create two rows for one reading, and Undo restores the same row.
--
-- Apply before deploying the app version that writes it: the app pulls every synced table, so
-- until this table exists sync stops with an error. Same conventions as 013.

create table body_measurement (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  date text not null,
  site text not null check (site in (
    'waist', 'chest', 'hips', 'neck', 'shoulders',
    'arm_left', 'arm_right', 'thigh_left', 'thigh_right', 'calf_left', 'calf_right'
  )),
  cm numeric not null check (cm > 0 and cm < 300),
  primary key (user_id, id),
  unique (user_id, date, site)
);

-- RLS, synced_at trigger and sync index, as in 004.
do $$
declare t text;
begin
  foreach t in array array['body_measurement'] loop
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
