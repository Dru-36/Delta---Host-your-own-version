-- Milestone 5: target mode, macro override and check-in date on the profile.
alter table profile
  add column target_mode text not null default 'adaptive' check (target_mode in ('adaptive', 'manual')),
  add column macro_override jsonb,
  add column last_check_in text;
