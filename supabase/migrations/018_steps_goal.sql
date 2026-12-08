-- Daily steps goal for Today's Activity card; null means the app's default (10,000). Apply before
-- deploying the app version that writes it: until then the server refuses the column and sync waits.
alter table profile add column if not exists steps_goal integer check (steps_goal between 1000 and 100000);
