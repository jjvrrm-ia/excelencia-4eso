-- Project-level least-privilege defaults for objects created by postgres.
-- Apply only after reviewing the impact on every public-schema client.
-- Existing object grants are unchanged except for the dedicated RLS event-trigger
-- function described below.
--
-- PostgreSQL's global default EXECUTE grant to PUBLIC is revoked for functions
-- created by postgres. This affects every schema, not just public. Preserve the
-- existing extension-function behavior explicitly in the extensions schema.
-- Supabase's internal supabase_admin defaults are intentionally not modified.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- PostgreSQL grants EXECUTE to PUBLIC by default globally. A per-schema
-- REVOKE cannot subtract that global default, so remove it for functions
-- created by postgres. Add explicit EXECUTE grants only where required.
alter default privileges for role postgres
  revoke execute on functions from public;

-- Existing postgres-owned extension functions are publicly executable. Keep
-- that behavior for future extension functions; otherwise the global revoke
-- above could break extension upgrades or newly installed functions.
alter default privileges for role postgres in schema extensions
  grant execute on functions to public;

do $$
declare
  rls_function oid;
begin
  -- Keep the SECURITY DEFINER function attached to the event trigger, but
  -- remove unnecessary direct EXECUTE access from API roles.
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
