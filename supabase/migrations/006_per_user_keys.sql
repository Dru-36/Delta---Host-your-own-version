-- Primary keys become (user_id, id) instead of id alone.
--
-- Some ids are the same for every account by design (the profile, each date's day_log, the
-- seeded exercises and foods), so that two devices never create two copies. With id alone as
-- the key, another account holding one of those ids made this account's upsert hit a row RLS
-- won't let it update, and the push failed. Keyed per user, accounts can never collide.
--
-- Apply this before deploying the app version that upserts on (user_id, id).

do $$
declare t text;
begin
  for t in select name from purge_tables loop
    execute format('alter table %I drop constraint %I', t, t || '_pkey');
    execute format('alter table %I add primary key (user_id, id)', t);
  end loop;
end $$;
