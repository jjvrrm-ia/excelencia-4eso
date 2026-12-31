-- End-to-end migration-chain test on an isolated PostgreSQL 17 database.
-- Synthetic auth/profile rows and probe objects are all rolled back.
begin;

insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002');

insert into public.excelencia_profiles(user_id,profile_name,payload) values
  ('00000000-0000-0000-0000-000000000001','GEMA RECIO','{"probe":"owner-one"}'::jsonb),
  ('00000000-0000-0000-0000-000000000002','GEMA RECIO','{"probe":"owner-two"}'::jsonb);

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.excelencia_profiles'::regclass) then
    raise exception 'RLS is not enabled on the profile table';
  end if;
  if has_table_privilege('anon','public.excelencia_profiles','select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'anon unexpectedly has profile table privileges';
  end if;
  if not has_table_privilege('authenticated','public.excelencia_profiles','select')
     or not has_table_privilege('authenticated','public.excelencia_profiles','insert')
     or not has_table_privilege('authenticated','public.excelencia_profiles','update')
     or has_table_privilege('authenticated','public.excelencia_profiles','delete,truncate,references,trigger,maintain') then
    raise exception 'authenticated profile table privileges are not least-privilege';
  end if;
  if (select count(*) from pg_policies
      where schemaname='public' and tablename='excelencia_profiles'
        and roles=array['authenticated']::name[]
        and cmd in ('SELECT','INSERT','UPDATE')) <> 3 then
    raise exception 'Expected three authenticated ownership policies';
  end if;
  if has_function_privilege('anon','public.rls_auto_enable()','execute')
     or has_function_privilege('authenticated','public.rls_auto_enable()','execute')
     or has_function_privilege('service_role','public.rls_auto_enable()','execute') then
    raise exception 'API roles can still execute the SECURITY DEFINER event-trigger function';
  end if;
  if not exists (
    select 1 from pg_event_trigger
    where evtname='ensure_rls' and evtenabled='O'
      and evtevent='ddl_command_end'
      and evtfoid='public.rls_auto_enable()'::regprocedure
  ) then
    raise exception 'RLS event trigger is missing or disabled';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform count(*) from public.excelencia_profiles;
    raise exception 'anon unexpectedly read the profile table';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare own_rows integer; other_rows integer; changed_rows integer;
begin
  select count(*) into own_rows from public.excelencia_profiles
    where user_id='00000000-0000-0000-0000-000000000001';
  select count(*) into other_rows from public.excelencia_profiles
    where user_id='00000000-0000-0000-0000-000000000002';
  if own_rows <> 1 or other_rows <> 0 then
    raise exception 'RLS owner isolation failed';
  end if;

  insert into public.excelencia_profiles(user_id,profile_name,payload)
    values ('00000000-0000-0000-0000-000000000001','SOFÍA RECIO','{"probe":"insert"}'::jsonb);

  update public.excelencia_profiles set payload='{"probe":"updated"}'::jsonb
    where user_id='00000000-0000-0000-0000-000000000001' and profile_name='GEMA RECIO';
  get diagnostics changed_rows=row_count;
  if changed_rows <> 1 then raise exception 'Owner update failed'; end if;

  update public.excelencia_profiles set payload='{"probe":"wrong-owner"}'::jsonb
    where user_id='00000000-0000-0000-0000-000000000002' and profile_name='GEMA RECIO';
  get diagnostics changed_rows=row_count;
  if changed_rows <> 0 then raise exception 'Cross-owner update unexpectedly changed a row'; end if;

  begin
    insert into public.excelencia_profiles(user_id,profile_name,payload)
      values ('00000000-0000-0000-0000-000000000002','SOFÍA RECIO','{}'::jsonb);
    raise exception 'Cross-owner insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    delete from public.excelencia_profiles
      where user_id='00000000-0000-0000-0000-000000000001';
    raise exception 'Authenticated unexpectedly deleted profile rows';
  exception when insufficient_privilege then
    null;
  end;

  begin
    execute 'truncate table public.excelencia_profiles';
    raise exception 'Authenticated unexpectedly truncated the profile table';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;

-- Verify future public objects inherit no anon/authenticated grants and RLS
-- still activates automatically. The surrounding transaction removes probes.
create table public.migration_chain_probe_table(id integer);
create sequence public.migration_chain_probe_sequence;
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.migration_chain_probe_table'::regclass) then
    raise exception 'New public table did not receive RLS';
  end if;
  if has_table_privilege('anon','public.migration_chain_probe_table','select,insert,update,delete,truncate,references,trigger,maintain')
     or has_table_privilege('authenticated','public.migration_chain_probe_table','select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'New public table inherited API-role grants';
  end if;
  if has_sequence_privilege('anon','public.migration_chain_probe_sequence','usage,select,update')
     or has_sequence_privilege('authenticated','public.migration_chain_probe_sequence','usage,select,update') then
    raise exception 'New public sequence inherited API-role grants';
  end if;
end;
$$;

rollback;
