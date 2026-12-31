-- Limit future postgres-created tables and sequences in public to explicit grants.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- The SECURITY DEFINER function is an internal DDL event-trigger callback,
-- not a client RPC endpoint. Keep the event trigger enabled but remove direct
-- EXECUTE privileges from all API-facing roles.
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
  else
    raise exception 'Expected SECURITY DEFINER event-trigger function public.rls_auto_enable() was not found or is not attached';
  end if;
end;
$$;

-- Fail closed: verify the event trigger remains active and the function is no
-- longer callable by the API roles.
do $$
begin
  if has_function_privilege('anon','public.rls_auto_enable()','execute')
     or has_function_privilege('authenticated','public.rls_auto_enable()','execute')
     or has_function_privilege('service_role','public.rls_auto_enable()','execute') then
    raise exception 'Client roles still have EXECUTE on public.rls_auto_enable()';
  end if;
  if not exists (
    select 1 from pg_event_trigger
    where evtname='ensure_rls' and evtenabled='O'
      and evtevent='ddl_command_end' and evtfoid='public.rls_auto_enable()'::regprocedure
  ) then
    raise exception 'ensure_rls event trigger is missing or disabled';
  end if;
end;
$$;
