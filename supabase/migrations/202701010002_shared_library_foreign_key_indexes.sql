-- Cover foreign keys used for joins and future administrative review.
-- These indexes keep document ownership, review and replacement lookups efficient.
create index if not exists excelencia_library_documents_uploaded_by_idx
  on public.excelencia_library_documents(uploaded_by);

create index if not exists excelencia_library_documents_reviewed_by_idx
  on public.excelencia_library_documents(reviewed_by);

create index if not exists excelencia_library_documents_replaces_idx
  on public.excelencia_library_documents(replaces_document_id);
