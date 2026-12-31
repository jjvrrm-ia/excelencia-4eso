-- Restrict the profile table to the operations used by the authenticated app.
-- Keep service_role privileges unchanged for trusted server-side administration.
revoke all on table public.excelencia_profiles from anon, authenticated;
grant select, insert, update on table public.excelencia_profiles to authenticated;

-- Recreate ownership policies with init-plan auth.uid() evaluation.
drop policy if exists "Users can read own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can read own Excelencia profiles"
  on public.excelencia_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can insert own Excelencia profiles"
  on public.excelencia_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can update own Excelencia profiles"
  on public.excelencia_profiles
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Fail closed if effective table privileges or RLS ownership policies are wrong.
do $$
begin
  if has_table_privilege('anon','public.excelencia_profiles','select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'anon unexpectedly retains privileges on excelencia_profiles';
  end if;
  if not has_table_privilege('authenticated','public.excelencia_profiles','select')
     or not has_table_privilege('authenticated','public.excelencia_profiles','insert')
     or not has_table_privilege('authenticated','public.excelencia_profiles','update') then
    raise exception 'authenticated must retain SELECT, INSERT and UPDATE';
  end if;
  if has_table_privilege('authenticated','public.excelencia_profiles','delete,truncate,references,trigger,maintain') then
    raise exception 'authenticated retains forbidden table privileges';
  end if;
  if (select count(*) from pg_policies
      where schemaname='public' and tablename='excelencia_profiles'
        and roles=array['authenticated']::name[]
        and cmd in ('SELECT','INSERT','UPDATE')) <> 3 then
    raise exception 'Expected exactly three authenticated ownership policies';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.excelencia_profiles'::regclass) then
    raise exception 'RLS must remain enabled';
  end if;
end;
$$;
