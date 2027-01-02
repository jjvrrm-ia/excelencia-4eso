-- Bind every shared-library metadata row to exactly one uploader-owned,
-- document-specific Storage object path. This prevents a member from attaching
-- metadata to another member's object or to a different document UUID.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'excelencia_library_storage_path_owner_document'
      and conrelid = 'public.excelencia_library_documents'::regclass
  ) then
    alter table public.excelencia_library_documents
      add constraint excelencia_library_storage_path_owner_document
      check (
        storage_path ~ (
          '^' || uploaded_by::text || '/' || id::text || '/[A-Za-z0-9._-]{1,100}$'
        )
      );
  end if;
end
$$;
