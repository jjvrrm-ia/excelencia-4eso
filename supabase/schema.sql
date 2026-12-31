create table if not exists public.excelencia_profiles (
 user_id uuid not null references auth.users(id) on delete cascade,
 profile_name text not null check (profile_name in ('GEMA RECIO','SOFÍA RECIO','JAVIER RECIO')),
 payload jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now(),
 primary key(user_id,profile_name)
);
alter table public.excelencia_profiles enable row level security;
drop policy if exists "Users can read own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can read own Excelencia profiles" on public.excelencia_profiles for select to authenticated using((select auth.uid())=user_id);
drop policy if exists "Users can insert own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can insert own Excelencia profiles" on public.excelencia_profiles for insert to authenticated with check((select auth.uid())=user_id);
drop policy if exists "Users can update own Excelencia profiles" on public.excelencia_profiles;
create policy "Users can update own Excelencia profiles" on public.excelencia_profiles for update to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
-- The Data API's default grants can include anon and broad write privileges.
-- Keep this table available only to signed-in users, with the three operations
-- required by the app. RLS below still limits every row to auth.uid().
revoke all on table public.excelencia_profiles from anon, authenticated;
grant select, insert, update on table public.excelencia_profiles to authenticated;
