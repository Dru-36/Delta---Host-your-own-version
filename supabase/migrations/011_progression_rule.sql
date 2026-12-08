-- How each exercise in a routine progresses: null = double progression. Apply before deploying
-- the app version that writes it: until then the server refuses the column and sync waits.
alter table routine_exercise add column if not exists progression text
  check (progression in ('double', 'linear', 'off'));
