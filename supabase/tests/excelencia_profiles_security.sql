-- Read-only security assertions for public.excelencia_profiles.
-- Run after schema.sql in a non-production test database or SQL Editor.
-- This script makes no table or policy changes.

do $$
declare
  table_rls boolean;
begin
  select c.relrowsecurity
    into table_rls
  from pg_class c
  where c.oid = 'public.excelencia_profiles'::regclass;

  if table_rls is distinct from true then
    raise exception 'RLS must be enabled on public.excelencia_profiles';
  end if;

  if has_table_privilege('anon', 'public.excelencia_profiles', 'select,insert,update,delete,truncate,references,trigger') then
    raise exception 'anon must have no table privileges on public.excelencia_profiles';
  end if;

  if not has_table_privilege('authenticated', 'public.excelencia_profiles', 'select')
     or not has_table_privilege('authenticated', 'public.excelencia_profiles', 'insert')
     or not has_table_privilege('authenticated', 'public.excelencia_profiles', 'update') then
    raise exception 'authenticated must retain select, insert and update';
  end if;

  if has_table_privilege('authenticated', 'public.excelencia_profiles', 'delete,truncate,references,trigger') then
    raise exception 'authenticated must not have delete, truncate, references or trigger privileges';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'excelencia_profiles'
      and policyname = 'Users can read own Excelencia profiles'
      and cmd = 'SELECT'
      and roles = array['authenticated']::name[]
      and qual like '%auth.uid()%user_id%'
  ) then
    raise exception 'Missing authenticated SELECT ownership policy';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'excelencia_profiles'
      and policyname = 'Users can insert own Excelencia profiles'
      and cmd = 'INSERT'
      and roles = array['authenticated']::name[]
      and with_check like '%auth.uid()%user_id%'
  ) then
    raise exception 'Missing authenticated INSERT ownership policy';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'excelencia_profiles'
      and policyname = 'Users can update own Excelencia profiles'
      and cmd = 'UPDATE'
      and roles = array['authenticated']::name[]
      and qual like '%auth.uid()%user_id%'
      and with_check like '%auth.uid()%user_id%'
  ) then
    raise exception 'Missing authenticated UPDATE ownership policy';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'excelencia_profiles'
      and cmd = 'DELETE'
  ) then
    raise exception 'Unexpected DELETE policy on profile data';
  end if;
end;
$$;
