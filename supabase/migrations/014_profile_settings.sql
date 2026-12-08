-- Profile settings: your own sleep need and gym (bar, plates, rest). All optional: null means the
-- app's default (sleep need from your recent nights; a 20 kg bar; 25 to 1.25 kg plates; 3 min
-- rest after barbell work, 90 s otherwise). Apply before deploying the app version that writes
-- them: until then the server refuses the columns and sync waits.
alter table profile
  add column if not exists sleep_need_min integer check (sleep_need_min between 300 and 720),
  add column if not exists bar_kg numeric check (bar_kg >= 0 and bar_kg <= 50),
  -- A JSON array of plate weights in kg, e.g. [25, 20, 15, 10, 5, 2.5, 1.25].
  add column if not exists plates_kg jsonb check (plates_kg is null or jsonb_typeof(plates_kg) = 'array'),
  add column if not exists rest_default_s integer check (rest_default_s between 0 and 900),
  add column if not exists rest_barbell_s integer check (rest_barbell_s between 0 and 900);
