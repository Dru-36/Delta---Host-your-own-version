-- Effort per set as reps in reserve (0 = taken to failure). Apply before deploying the app
-- version that writes it: until then the server refuses the column and sync waits.
alter table session_set add column rir numeric check (rir >= 0 and rir <= 10);
