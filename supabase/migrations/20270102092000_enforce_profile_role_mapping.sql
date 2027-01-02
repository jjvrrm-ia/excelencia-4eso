-- Enforce the agreed project roles at the database boundary:
-- Gema and Sofía are members; Javier is the library administrator.
alter table public.excelencia_library_members
  drop constraint if exists excelencia_library_members_profile_role_check;

alter table public.excelencia_library_members
  add constraint excelencia_library_members_profile_role_check
  check (
    (member_label = 'JAVIER RECIO' and role = 'admin')
    or
    (member_label in ('GEMA RECIO','SOFÍA RECIO') and role = 'member')
  );
