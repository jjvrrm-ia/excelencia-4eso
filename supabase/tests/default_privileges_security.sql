-- Integration test for public-schema default privileges and the RLS event trigger.
-- Run only against an isolated PostgreSQL 17 database. All objects are rolled back.

begin;

do $$
begin
  if has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
     or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute')
     or has_function_privilege('service_role', 'public.rls_auto_enable()', 'execute') then
    raise exception 'RLS event-trigger function is still executable by client roles';
  end if;
end;
$$;

create table public.default_acl_postgres_probe (id integer);
create sequence public.default_acl_postgres_sequence;
create function public.default_acl_postgres_function() returns integer
  language sql as $$ select 1 $$;

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.default_acl_postgres_probe'::regclass) then
    raise exception 'RLS event trigger did not enable RLS after EXECUTE was revoked';
  end if;
  if has_table_privilege('anon','public.default_acl_postgres_probe','select,insert,update,delete,truncate,references,trigger,maintain')
     or has_table_privilege('authenticated','public.default_acl_postgres_probe','select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'postgres-created table inherited client privileges';
  end if;
  if has_sequence_privilege('anon','public.default_acl_postgres_sequence','usage,select,update')
     or has_sequence_privilege('authenticated','public.default_acl_postgres_sequence','usage,select,update') then
    raise exception 'postgres-created sequence inherited client privileges';
  end if;
  if has_function_privilege('anon','public.default_acl_postgres_function()','execute')
     or has_function_privilege('authenticated','public.default_acl_postgres_function()','execute') then
    raise exception 'postgres-created function inherited client EXECUTE';
  end if;
end;
$$;

set local role supabase_admin;
create table public.default_acl_admin_probe (id integer);
create sequence public.default_acl_admin_sequence;
create function public.default_acl_admin_function() returns integer
  language sql as $$ select 1 $$;
reset role;

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.default_acl_admin_probe'::regclass) then
    raise exception 'RLS event trigger did not enable RLS for a supabase_admin-created table';
  end if;
  if has_table_privilege('anon','public.default_acl_admin_probe','select,insert,update,delete,truncate,references,trigger,maintain')
     or has_table_privilege('authenticated','public.default_acl_admin_probe','select,insert,update,delete,truncate,references,trigger,maintain') then
    raise exception 'supabase_admin-created table inherited client privileges';
  end if;
  if has_sequence_privilege('anon','public.default_acl_admin_sequence','usage,select,update')
     or has_sequence_privilege('authenticated','public.default_acl_admin_sequence','usage,select,update') then
    raise exception 'supabase_admin-created sequence inherited client privileges';
  end if;
  if has_function_privilege('anon','public.default_acl_admin_function()','execute')
     or has_function_privilege('authenticated','public.default_acl_admin_function()','execute') then
    raise exception 'supabase_admin-created function inherited client EXECUTE';
  end if;
end;
$$;

rollback;
