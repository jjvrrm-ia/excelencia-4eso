-- Integration checks for public.excelencia_profiles.
-- Run only against an isolated test database. All inserted rows are rolled back.

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002');

insert into public.excelencia_profiles (user_id, profile_name, payload) values
  ('00000000-0000-0000-0000-000000000001', 'GEMA RECIO', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000002', 'GEMA RECIO', '{}'::jsonb);

do $$
declare
  table_rls boolean;
begin
  select c.relrowsecurity into table_rls
  from pg_class c where c.oid = 'public.excelencia_profiles'::regclass;

  if table_rls is distinct from true then
    raise exception 'RLS must be enabled on public.excelencia_profiles';
  end if;

  if has_table_privilege('anon', 'public.excelencia_profiles', 'select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'anon must have no table privileges on public.excelencia_profiles';
  end if;

  if not has_table_privilege('authenticated', 'public.excelencia_profiles', 'select')
     or not has_table_privilege('authenticated', 'public.excelencia_profiles', 'insert')
     or not has_table_privilege('authenticated', 'public.excelencia_profiles', 'update') then
    raise exception 'authenticated must retain select, insert and update';
  end if;

  if has_table_privilege('authenticated', 'public.excelencia_profiles', 'delete,truncate,references,trigger,maintain') then
    raise exception 'authenticated must not have delete, truncate, references or trigger privileges';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'excelencia_profiles'
      and policyname = 'Users can read own Excelencia profiles'
      and cmd = 'SELECT' and roles = array['authenticated']::name[]
      and qual like '%auth.uid()%user_id%'
  ) then raise exception 'Missing authenticated SELECT ownership policy'; end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'excelencia_profiles'
      and policyname = 'Users can insert own Excelencia profiles'
      and cmd = 'INSERT' and roles = array['authenticated']::name[]
      and with_check like '%auth.uid()%user_id%'
  ) then raise exception 'Missing authenticated INSERT ownership policy'; end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'excelencia_profiles'
      and policyname = 'Users can update own Excelencia profiles'
      and cmd = 'UPDATE' and roles = array['authenticated']::name[]
      and qual like '%auth.uid()%user_id%'
      and with_check like '%auth.uid()%user_id%'
  ) then raise exception 'Missing authenticated UPDATE ownership policy'; end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'excelencia_profiles'
      and cmd = 'DELETE'
  ) then raise exception 'Unexpected DELETE policy on profile data'; end if;
end;
$$;

-- Anonymous clients must not be able to read or insert.
set local role anon;
do $$
begin
  begin
    perform count(*) from public.excelencia_profiles;
    raise exception 'anon unexpectedly read profile rows';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.excelencia_profiles (user_id, profile_name, payload)
    values ('00000000-0000-0000-0000-000000000001', 'SOFÍA RECIO', '{}'::jsonb);
    raise exception 'anon unexpectedly inserted a profile row';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- An authenticated user can read and edit only their own rows.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

do $$
declare
  own_rows integer;
  other_rows integer;
  changed_rows integer;
begin
  select count(*) into own_rows
  from public.excelencia_profiles
  where user_id = '00000000-0000-0000-0000-000000000001';
  if own_rows <> 1 then raise exception 'authenticated user cannot read their own row'; end if;

  select count(*) into other_rows
  from public.excelencia_profiles
  where user_id = '00000000-0000-0000-0000-000000000002';
  if other_rows <> 0 then raise exception 'authenticated user can read another user row'; end if;

  insert into public.excelencia_profiles (user_id, profile_name, payload)
  values ('00000000-0000-0000-0000-000000000001', 'SOFÍA RECIO', '{}'::jsonb);

  update public.excelencia_profiles
  set payload = '{"test":"updated"}'::jsonb
  where user_id = '00000000-0000-0000-0000-000000000001'
    and profile_name = 'GEMA RECIO';
  get diagnostics changed_rows = row_count;
  if changed_rows <> 1 then raise exception 'authenticated user cannot update their own row'; end if;

  update public.excelencia_profiles
  set payload = '{"test":"wrong-owner"}'::jsonb
  where user_id = '00000000-0000-0000-0000-000000000002'
    and profile_name = 'GEMA RECIO';
  get diagnostics changed_rows = row_count;
  if changed_rows <> 0 then raise exception 'authenticated user updated another user row'; end if;

  begin
    insert into public.excelencia_profiles (user_id, profile_name, payload)
    values ('00000000-0000-0000-0000-000000000002', 'SOFÍA RECIO', '{}'::jsonb);
    raise exception 'authenticated user inserted a row for another user';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.excelencia_profiles
    where user_id = '00000000-0000-0000-0000-000000000001';
    raise exception 'authenticated user unexpectedly deleted profile data';
  exception when insufficient_privilege then null;
  end;

  begin
    execute 'truncate table public.excelencia_profiles';
    raise exception 'authenticated user unexpectedly truncated profile data';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
