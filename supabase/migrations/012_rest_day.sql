-- A day marked as planned rest, which keeps the streak. Apply before deploying the app version
-- that writes it: until then the server refuses the column and sync waits.
alter table day_log add column if not exists rest_day boolean not null default false;
