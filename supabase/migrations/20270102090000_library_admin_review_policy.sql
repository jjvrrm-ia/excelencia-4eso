-- Allow only active library administrators to review pending documents.
-- Authenticated members may update review fields only; the original metadata remains immutable.
grant update (review_status, reviewed_by, reviewed_at, review_note)
  on public.excelencia_library_documents to authenticated;

drop policy if exists "Active library admins can review pending documents"
  on public.excelencia_library_documents;
create policy "Active library admins can review pending documents"
  on public.excelencia_library_documents
  for update to authenticated
  using (
    review_status = 'pending'
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid())
        and m.active = true
        and m.role = 'admin'
    )
  )
  with check (
    review_status in ('verified','rejected')
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
    and exists (
      select 1 from public.excelencia_library_members m
      where m.user_id = (select auth.uid())
        and m.active = true
        and m.role = 'admin'
    )
  );
