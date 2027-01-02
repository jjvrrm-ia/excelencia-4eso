-- EXCELENCIA: biblioteca académica compartida.
-- Migración independiente. NO ejecutar en producción hasta validar miembros, RLS y Storage.
-- Las membresías se provisionan por un administrador con acceso SQL seguro / service role.
-- No contiene correos, UUIDs ni credenciales.

create table if not exists public.excelencia_library_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  member_label text not null unique check (member_label in ('GEMA RECIO','SOFÍA RECIO','JAVIER RECIO')),
  role text not null default 'member' check (role in ('admin','member')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.excelencia_library_members enable row level security;

create table if not exists public.excelencia_library_documents (
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 120),
  subject text not null check (char_length(subject) between 1 and 100),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
  evaluation text null check (evaluation is null or evaluation in ('1ª evaluación','2ª evaluación','3ª evaluación','Curso completo')),
  unit text null check (unit is null or char_length(unit) <= 120),
  material_type text not null check (material_type in ('programacion','apuntes','ejercicios','examen_practica','presentacion','otro')),
  source_type text not null check (source_type in ('docente_oficial','apuntes_personales','ejercicios','material_complementario','ia','otro')),
  source_detail text null check (source_detail is null or char_length(source_detail) <= 180),
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null,
  byte_size bigint not null check (byte_size between 1 and 20971520),
  uploaded_by uuid not null references auth.users(id),
  uploaded_at timestamptz not null default now(),
  review_status text not null default 'pending' check (review_status in ('pending','verified','rejected')),
  reviewed_by uuid null references auth.users(id),
  reviewed_at timestamptz null,
  review_note text null check (review_note is null or char_length(review_note) <= 500),
  replaces_document_id uuid null references public.excelencia_library_documents(id),
  constraint excelencia_library_storage_path_owner_document check (
    storage_path ~ (
      '^' || uploaded_by::text || '/' || id::text || '/[A-Za-z0-9._-]{1,100});

create index if not exists excelencia_library_documents_uploaded_at_idx
  on public.excelencia_library_documents(uploaded_at desc);
create index if not exists excelencia_library_documents_subject_idx
  on public.excelencia_library_documents(subject, academic_year);

alter table public.excelencia_library_documents enable row level security;

-- Explicit Data API privileges. RLS still determines which rows each member sees.
revoke all on public.excelencia_library_members from public, anon, authenticated;
grant select on public.excelencia_library_members to authenticated;
revoke all on public.excelencia_library_documents from public, anon, authenticated;
grant select, insert on public.excelencia_library_documents to authenticated;


-- Membership records are not self-service. Provision only three verified auth.users IDs
-- via a trusted administrative channel after confirming the three intended accounts.
drop policy if exists "Library members can read their own membership" on public.excelencia_library_members;
create policy "Library members can read their own membership"
  on public.excelencia_library_members for select to authenticated
  using ((select auth.uid()) = user_id and active = true);

drop policy if exists "Active library members can read documents" on public.excelencia_library_documents;
create policy "Active library members can read documents"
  on public.excelencia_library_documents for select to authenticated
  using (exists (
    select 1 from public.excelencia_library_members m
    where m.user_id = (select auth.uid()) and m.active = true
  ));

drop policy if exists "Active library members can add documents" on public.excelencia_library_documents;
create policy "Active library members can add documents"
  on public.excelencia_library_documents for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and review_status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
  );

-- No UPDATE or DELETE policy for authenticated users:
-- original metadata and review history cannot be silently overwritten or deleted.
-- A future reviewed-document workflow should append an audit event / new version.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'excelencia-biblioteca',
  'excelencia-biblioteca',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/markdown',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Active library members can upload their own files" on storage.objects;
create policy "Active library members can upload their own files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'excelencia-biblioteca'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
  );

drop policy if exists "Active library members can read library files" on storage.objects;
create policy "Active library members can read library files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'excelencia-biblioteca'
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
    and exists (
      select 1 from public.excelencia_library_documents d
      where d.storage_path = storage.objects.name
    )
  );

-- Intentionally no authenticated UPDATE/DELETE policies on storage.objects.
-- File versions are append-only. Orphan cleanup is an administrator-only maintenance task.

    )
  ),
  constraint excelencia_library_not_self_replacement check (replaces_document_id is null or replaces_document_id <> id)
);

create index if not exists excelencia_library_documents_uploaded_at_idx
  on public.excelencia_library_documents(uploaded_at desc);
create index if not exists excelencia_library_documents_subject_idx
  on public.excelencia_library_documents(subject, academic_year);

alter table public.excelencia_library_documents enable row level security;

-- Explicit Data API privileges. RLS still determines which rows each member sees.
revoke all on public.excelencia_library_members from public, anon, authenticated;
grant select on public.excelencia_library_members to authenticated;
revoke all on public.excelencia_library_documents from public, anon, authenticated;
grant select, insert on public.excelencia_library_documents to authenticated;


-- Membership records are not self-service. Provision only three verified auth.users IDs
-- via a trusted administrative channel after confirming the three intended accounts.
drop policy if exists "Library members can read their own membership" on public.excelencia_library_members;
create policy "Library members can read their own membership"
  on public.excelencia_library_members for select to authenticated
  using ((select auth.uid()) = user_id and active = true);

drop policy if exists "Active library members can read documents" on public.excelencia_library_documents;
create policy "Active library members can read documents"
  on public.excelencia_library_documents for select to authenticated
  using (exists (
    select 1 from public.excelencia_library_members m
    where m.user_id = (select auth.uid()) and m.active = true
  ));

drop policy if exists "Active library members can add documents" on public.excelencia_library_documents;
create policy "Active library members can add documents"
  on public.excelencia_library_documents for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and review_status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
  );

-- No UPDATE or DELETE policy for authenticated users:
-- original metadata and review history cannot be silently overwritten or deleted.
-- A future reviewed-document workflow should append an audit event / new version.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'excelencia-biblioteca',
  'excelencia-biblioteca',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/markdown',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Active library members can upload their own files" on storage.objects;
create policy "Active library members can upload their own files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'excelencia-biblioteca'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
  );

drop policy if exists "Active library members can read library files" on storage.objects;
create policy "Active library members can read library files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'excelencia-biblioteca'
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
    and exists (
      select 1 from public.excelencia_library_documents d
      where d.storage_path = storage.objects.name
    )
  );

-- Intentionally no authenticated UPDATE/DELETE policies on storage.objects.
-- File versions are append-only. Orphan cleanup is an administrator-only maintenance task.
