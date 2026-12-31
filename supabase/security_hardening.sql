-- Project-level least-privilege defaults for the exposed public schema.
-- Apply only after reviewing the impact on every public-schema client.
-- Run as postgres (or another superuser). This does not change existing table
-- grants except the dedicated RLS event-trigger function described below.

do $$
declare
  role_to_harden name;
  rls_function oid;
begin
  -- New public tables and sequences should not be reachable by client roles
  -- until an explicit GRANT is added for that particular object.
  for role_to_harden in
    select rolname from pg_roles where rolname in ('postgres', 'supabase_admin')
  loop
    execute format(
      'alter default privileges for role %I in schema public revoke all on tables from anon, authenticated',
      role_to_harden
    );
    execute format(
      'alter default privileges for role %I in schema public revoke all on sequences from anon, authenticated',
      role_to_harden
    );
    execute format(
      'alter default privileges for role %I in schema public revoke execute on functions from anon, authenticated',
      role_to_harden
    );
    -- PostgreSQL grants EXECUTE to PUBLIC by default globally; a per-schema
    -- REVOKE cannot subtract that global default, so remove it for these
    -- object-creating roles. Explicit grants remain available where needed.
    execute format(
      'alter default privileges for role %I revoke execute on functions from public',
      role_to_harden
    );
  end loop;

  -- This project has an event-trigger function that automatically enables
  -- RLS on new public tables. Keep it attached to the event trigger, but do
  -- not expose its SECURITY DEFINER EXECUTE privilege to API client roles.
  rls_function := to_regprocedure('public.rls_auto_enable()');
  if rls_function is not null and exists (
    select 1
    from pg_event_trigger e
    join pg_proc p on p.oid = e.evtfoid
    where e.evtfoid = rls_function
      and p.prorettype = 'event_trigger'::regtype
      and p.prosecdef
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role';
  end if;
end;
$$;
