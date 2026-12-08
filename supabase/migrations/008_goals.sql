-- Goals: maintain, cut or gain at a weekly rate, and the maintenance estimate behind each target
-- (which can now differ from the target itself). Apply before deploying the app version that
-- writes them.
alter table profile
  add column goal text not null default 'maintain' check (goal in ('maintain', 'cut', 'gain')),
  add column goal_rate_pct numeric;

alter table target
  add column maintenance_kcal numeric;
