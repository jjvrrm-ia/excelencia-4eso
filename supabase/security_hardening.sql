-- Restrict future tables and sequences created by postgres in the exposed
-- public schema. Do not change global function EXECUTE defaults: doing so would
-- alter function accessibility in every schema, including Supabase-managed ones.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- The event-trigger function is not a client API. Keep the event trigger itself
-- enabled, but remove direct RPC execution from API roles.
do $$
declare
  rls_function oid;
begin
  rls_function := to_regprocedure('public.rls_auto_enable()');
  if rls_function is not null and exists (
    select 1
    from pg_event_trigger e
    join pg_proc p on p.oid=e.evtfoid
    where e.evtfoid=rls_function
      and p.prorettype='event_trigger'::regtype
      and p.prosecdef
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role';
  end if;
end;
$$;
