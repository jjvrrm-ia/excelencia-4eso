-- Pending and rejected documents are visible only to their uploader and active library admins.
-- All active library members can read documents only after administrative verification.
drop policy if exists "Active library members can read documents"
  on public.excelencia_library_documents;
create policy "Members can read verified documents and review their own submissions"
  on public.excelencia_library_documents
  for select to authenticated
  using (
    exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
    and (
      review_status = 'verified'
      or uploaded_by = (select auth.uid())
      or exists (
        select 1 from public.excelencia_library_members admin_member
        where admin_member.user_id = (select auth.uid())
          and admin_member.active = true
          and admin_member.role = 'admin'
      )
    )
  );

drop policy if exists "Active library members can read library files"
  on storage.objects;
create policy "Members can read verified files and review their own submissions"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'excelencia-biblioteca'
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid()) and m.active = true
    )
    and exists (
      select 1 from public.excelencia_library_documents d
      where d.storage_path = storage.objects.name
        and (
          d.review_status = 'verified'
          or d.uploaded_by = (select auth.uid())
          or exists (
            select 1 from public.excelencia_library_members admin_member
            where admin_member.user_id = (select auth.uid())
              and admin_member.active = true
              and admin_member.role = 'admin'
          )
        )
    )
  );
