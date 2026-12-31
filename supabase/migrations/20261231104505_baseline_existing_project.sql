-- Baseline of the application's custom Supabase objects as verified on 2026-12-31.
-- No profile rows are inserted, updated, deleted, or copied by this migration.

create table if not exists public.excelencia_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_name text not null
    check (profile_name in ('GEMA RECIO','SOFÍA RECIO','JAVIER RECIO')),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, profile_name)
);

alter table public.excelencia_profiles enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='excelencia_profiles'
      and policyname='Users can read own Excelencia profiles'
  ) then
    create policy "Users can read own Excelencia profiles"
      on public.excelencia_profiles for select to authenticated
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='excelencia_profiles'
      and policyname='Users can insert own Excelencia profiles'
  ) then
    create policy "Users can insert own Excelencia profiles"
      on public.excelencia_profiles for insert to authenticated
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='excelencia_profiles'
      and policyname='Users can update own Excelencia profiles'
  ) then
    create policy "Users can update own Excelencia profiles"
      on public.excelencia_profiles for update to authenticated
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end;
$$;

-- Preserve the existing RLS auto-enable mechanism as a database event trigger.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'pg_temp'
as $function$
declare
  cmd record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
    if cmd.schema_name is not null
       and cmd.schema_name in ('public')
       and cmd.schema_name not in ('pg_catalog','information_schema')
       and cmd.schema_name not like 'pg_toast%'
       and cmd.schema_name not like 'pg_temp%' then
      begin
        execute format('alter table if exists %s enable row level security', cmd.object_identity);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
          raise;
      end;
    else
      raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)',
        cmd.object_identity, cmd.schema_name;
    end if;
  end loop;
end;
$function$;

grant execute on function public.rls_auto_enable() to anon, authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname='ensure_rls') then
    execute 'create event trigger ensure_rls on ddl_command_end
      when tag in (''CREATE TABLE'', ''CREATE TABLE AS'', ''SELECT INTO'')
      execute function public.rls_auto_enable()';
  end if;
end;
$$;

-- These grants reproduce the pre-hardening state captured by the baseline.
-- The following versioned security migrations narrow them deliberately.
grant all on table public.excelencia_profiles to anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to anon, authenticated, service_role;

-- Fail closed if the live table differs from the verified baseline.
do $$
begin
  if (select count(*) from information_schema.columns
      where table_schema='public' and table_name='excelencia_profiles') <> 4 then
    raise exception 'Baseline check failed: unexpected excelencia_profiles column count';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.excelencia_profiles'::regclass
      and contype='p'
      and pg_get_constraintdef(oid)='PRIMARY KEY (user_id, profile_name)'
  ) then
    raise exception 'Baseline check failed: expected profile primary key is missing';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.excelencia_profiles'::regclass
      and contype='f'
      and confrelid='auth.users'::regclass
  ) then
    raise exception 'Baseline check failed: expected auth.users foreign key is missing';
  end if;
  if not exists (
    select 1 from pg_event_trigger
    where evtname='ensure_rls' and evtenabled='O'
      and evtevent='ddl_command_end'
  ) then
    raise exception 'Baseline check failed: ensure_rls event trigger is missing or disabled';
  end if;
end;
$$;
