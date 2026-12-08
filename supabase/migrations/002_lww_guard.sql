-- Last write wins on the server too: an upsert carrying an older updated_at than the stored
-- row keeps the stored data, but still bumps synced_at so the stale device pulls the winner.
create or replace function set_synced_at() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    new := old;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
