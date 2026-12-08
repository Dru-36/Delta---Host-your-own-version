-- Google Health phase 1 (sleep timeline): the main sleep stretch by stretch, as Google staged it.
-- One jsonb value per night, well under 1 KB:
--   { "v": 1, "stages": [[start, length, stage], ...], "stirs": [[start, length], ...],
--     "out": [[start, length], ...], "fallAsleepMin": 12 }
-- Times are minutes from sleep_start; stage is d, l, r, w (deep, light, REM, awake) or a, s
-- (asleep, restless) for an unstaged night. Null when Google sent no stages.
--
-- Apply before deploying the app version that writes it: the app pushes every column it has, so
-- until this column exists health_day rows fail to sync. Nullable, so existing rows are untouched.

alter table health_day add column if not exists sleep_timeline jsonb;
