-- Free projects pause after a week without database activity. A scheduled GitHub Action
-- calls this twice a week so a week away from the app doesn't pause the backend.
-- It returns a constant and touches no user data.
create or replace function keepalive() returns integer
language sql stable as $$ select 1 $$;

revoke execute on function keepalive() from public;
grant execute on function keepalive() to anon, authenticated;
