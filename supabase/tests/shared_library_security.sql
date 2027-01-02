-- Executed only in a disposable PostgreSQL service by CI.
insert into auth.users(id) values
 ('00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-000000000003'),
 ('00000000-0000-0000-0000-000000000004');

insert into public.excelencia_library_members(user_id,member_label,role) values
 ('00000000-0000-0000-0000-000000000001','GEMA RECIO','member'),
 ('00000000-0000-0000-0000-000000000002','SOFÍA RECIO','member'),
 ('00000000-0000-0000-0000-000000000003','JAVIER RECIO','admin');

-- The database rejects any attempt to grant admin to a student or downgrade Javier.
do $role_check$
begin
  begin
    update public.excelencia_library_members set role = 'admin'
      where user_id = '00000000-0000-0000-0000-000000000001';
    raise exception 'Gema was incorrectly allowed to receive the admin role';
  exception when check_violation then
    null;
  end;
  begin
    update public.excelencia_library_members set role = 'member'
      where user_id = '00000000-0000-0000-0000-000000000003';
    raise exception 'Javier was incorrectly allowed to lose the admin role';
  exception when check_violation then
    null;
  end;
end $role_check$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

insert into public.excelencia_library_documents(
 id,title,subject,academic_year,material_type,source_type,original_filename,
 storage_path,mime_type,byte_size,uploaded_by
) values (
 '10000000-0000-0000-0000-000000000001','Documento de prueba','Matemáticas B','2026-2027',
 'apuntes','apuntes_personales','prueba.pdf',
 '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000001/prueba.pdf',
 'application/pdf',1024,'00000000-0000-0000-0000-000000000001'
);

insert into storage.objects(id,bucket_id,name) values (
 '20000000-0000-0000-0000-000000000001','excelencia-biblioteca',
 '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000001/prueba.pdf'
);

-- An authenticated member may upload only to their own folder, but an object
-- without a matching metadata row must remain unreadable through the library.
insert into storage.objects(id,bucket_id,name) values (
 '20000000-0000-0000-0000-000000000008','excelencia-biblioteca',
 '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000008/orphan.pdf'
);

do $test$
begin
  if (select count(*) from storage.objects
      where bucket_id='excelencia-biblioteca'
        and name like '%/10000000-0000-0000-0000-000000000008/orphan.pdf') <> 0 then
    raise exception 'Un objeto huérfano puede leerse sin metadatos asociados';
  end if;
end $test$;

do $test$
begin
  if (select count(*) from public.excelencia_library_documents) <> 1 then
    raise exception 'El miembro propietario no puede leer su documento';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 1 then
    raise exception 'El miembro propietario no puede leer su archivo';
  end if;
  if (select count(*) from public.excelencia_library_members) <> 1 then
    raise exception 'El miembro solo debe ver su propia membresía';
  end if;
end $test$;

-- Gema, como miembro, no puede aprobar ni rechazar documentos.
do $$
declare affected integer;
begin
  update public.excelencia_library_documents
    set review_status = 'verified',
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = '10000000-0000-0000-0000-000000000001'
      and review_status = 'pending';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'Un miembro sin rol admin ha podido revisar documentos';
  end if;
end $$;

-- Otro miembro no puede ver ni descargar un documento todavía pendiente.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 0 then
    raise exception 'Un miembro distinto del autor puede ver un documento pendiente';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 0 then
    raise exception 'Un miembro distinto del autor puede descargar un archivo pendiente';
  end if;
  if (select count(*) from public.excelencia_library_members) <> 1 then
    raise exception 'El segundo miembro solo debe ver su propia membresía';
  end if;
end $$;

-- Javier, como administrador activo, puede revisar un documento pendiente.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  update public.excelencia_library_documents
    set review_status = 'verified',
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = '10000000-0000-0000-0000-000000000001'
      and review_status = 'pending';
  if not found then
    raise exception 'El administrador activo no pudo aprobar el documento pendiente';
  end if;
  if (select count(*) from public.excelencia_library_documents
      where id = '10000000-0000-0000-0000-000000000001'
        and review_status = 'verified'
        and reviewed_by = auth.uid()
        and reviewed_at is not null) <> 1 then
    raise exception 'La revisión administrativa no quedó registrada correctamente';
  end if;
end $$;

-- Tras la aprobación, los demás miembros pueden leer y descargar el documento compartido.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 1 then
    raise exception 'El segundo miembro no ve el documento verificado';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 1 then
    raise exception 'El segundo miembro no puede leer el archivo verificado';
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 1 then
    raise exception 'El administrador no ve el documento verificado';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 1 then
    raise exception 'El administrador no puede leer el archivo verificado';
  end if;
end $$;

-- Aporta un segundo documento pendiente y el administrador lo rechaza.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
insert into public.excelencia_library_documents(
 id,title,subject,academic_year,material_type,source_type,original_filename,
 storage_path,mime_type,byte_size,uploaded_by
) values (
 '10000000-0000-0000-0000-000000000010','Documento rechazado','Matemáticas B','2026-2027',
 'apuntes','apuntes_personales','rechazado.pdf',
 '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000010/rechazado.pdf',
 'application/pdf',1024,'00000000-0000-0000-0000-000000000001'
);
insert into storage.objects(id,bucket_id,name) values (
 '20000000-0000-0000-0000-000000000010','excelencia-biblioteca',
 '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000010/rechazado.pdf'
);

-- Un miembro distinto del autor sigue sin poder ver el segundo documento pendiente.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 1 then
    raise exception 'Un miembro puede ver un segundo documento pendiente ajeno';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 1 then
    raise exception 'Un miembro puede descargar un segundo archivo pendiente ajeno';
  end if;
end $$;

-- El administrador puede ver y rechazar el segundo documento.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  update public.excelencia_library_documents
    set review_status = 'rejected',
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = '10000000-0000-0000-0000-000000000010'
      and review_status = 'pending';
  if not found then
    raise exception 'El administrador activo no pudo rechazar el documento pendiente';
  end if;
end $$;

-- Tras el rechazo, solo el autor y el administrador conservan acceso al documento.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 1 then
    raise exception 'Un miembro puede ver un documento rechazado ajeno';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 1 then
    raise exception 'Un miembro puede descargar un archivo rechazado ajeno';
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 2 then
    raise exception 'El autor no puede consultar su propio documento rechazado';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 2 then
    raise exception 'El autor no puede consultar su propio archivo rechazado';
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 2 then
    raise exception 'El administrador no puede consultar el documento rechazado';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 2 then
    raise exception 'El administrador no puede consultar el archivo rechazado';
  end if;
end $$;

-- Una cuarta cuenta autenticada, pero sin membresía, no puede leer ni aportar.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 0 then
    raise exception 'Una cuenta ajena ha podido leer documentos';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 0 then
    raise exception 'Una cuenta ajena ha podido leer archivos';
  end if;
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by
    ) values (
      '10000000-0000-0000-0000-000000000004','Intruso','Matemáticas B','2026-2027',
      'apuntes','apuntes_personales','intruso.pdf',
      '00000000-0000-0000-0000-000000000004/intruso.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000004'
    );
    raise exception 'Una cuenta ajena ha podido aportar documentos';
  exception when insufficient_privilege then
    null;
  end;
end $$;


-- A metadata row cannot point to another member's folder or another document ID.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $test$
begin
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by
    ) values (
      '10000000-0000-0000-0000-000000000008','Ruta de otro miembro','Matemáticas B','2026-2027',
      'apuntes','apuntes_personales','ajeno.pdf',
      '00000000-0000-0000-0000-000000000002/10000000-0000-0000-0000-000000000008/ajeno.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000001'
    );
    raise exception 'Se ha permitido asociar metadatos a la carpeta de otro miembro';
  exception when check_violation then
    null;
  end;
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by
    ) values (
      '10000000-0000-0000-0000-000000000009','ID de otro documento','Matemáticas B','2026-2027',
      'apuntes','apuntes_personales','ajeno.pdf',
      '00000000-0000-0000-0000-000000000001/10000000-0000-0000-0000-000000000001/ajeno.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000001'
    );
    raise exception 'Se ha permitido asociar metadatos a otro ID de documento';
  exception when check_violation then
    null;
  end;
end $test$;

-- Reactiva A para comprobar que no puede falsificar el autor ni marcar como verificado.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
begin
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by
    ) values (
      '10000000-0000-0000-0000-000000000005','Autor falso','Matemáticas B','2026-2027',
      'apuntes','apuntes_personales','falso.pdf',
      '00000000-0000-0000-0000-000000000001/falso.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000002'
    );
    raise exception 'Se ha permitido falsificar uploaded_by';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by,review_status
    ) values (
      '10000000-0000-0000-0000-000000000006','Falso verificado','Matemáticas B','2026-2027',
      'apuntes','docente_oficial','verificado.pdf',
      '00000000-0000-0000-0000-000000000001/verificado.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000001','verified'
    );
    raise exception 'Se ha permitido autoaprobar un documento';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.excelencia_library_documents set title='Sobrescrito'
      where id='10000000-0000-0000-0000-000000000001';
    raise exception 'Se ha permitido modificar metadatos';
  exception when insufficient_privilege then
    null;
  end;
  begin
    delete from public.excelencia_library_documents
      where id='10000000-0000-0000-0000-000000000001';
    raise exception 'Se ha permitido borrar metadatos';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into storage.objects(id,bucket_id,name) values (
      '20000000-0000-0000-0000-000000000002','excelencia-biblioteca',
      '00000000-0000-0000-0000-000000000002/otro.pdf'
    );
    raise exception 'Se ha permitido subir a la carpeta de otra cuenta';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
do $$
begin
  if has_table_privilege('authenticated','public.excelencia_library_documents','UPDATE') then
    raise exception 'authenticated conserva privilegio UPDATE';
  end if;
  if has_table_privilege('authenticated','public.excelencia_library_documents','DELETE') then
    raise exception 'authenticated conserva privilegio DELETE';
  end if;
  if has_table_privilege('anon','public.excelencia_library_documents','SELECT') then
    raise exception 'anon conserva privilegio SELECT';
  end if;
end $$;


-- Un miembro desactivado pierde lectura y capacidad de aportar.
reset role;
update public.excelencia_library_members
  set active = false
  where user_id = '00000000-0000-0000-0000-000000000003';

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  if (select count(*) from public.excelencia_library_documents) <> 0 then
    raise exception 'Un miembro desactivado puede leer documentos';
  end if;
  if (select count(*) from storage.objects where bucket_id='excelencia-biblioteca') <> 0 then
    raise exception 'Un miembro desactivado puede leer archivos';
  end if;
  begin
    insert into public.excelencia_library_documents(
      id,title,subject,academic_year,material_type,source_type,original_filename,
      storage_path,mime_type,byte_size,uploaded_by
    ) values (
      '10000000-0000-0000-0000-000000000007','Miembro desactivado','Matemáticas B','2026-2027',
      'apuntes','apuntes_personales','desactivado.pdf',
      '00000000-0000-0000-0000-000000000003/desactivado.pdf',
      'application/pdf',1024,'00000000-0000-0000-0000-000000000003'
    );
    raise exception 'Un miembro desactivado puede aportar documentos';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
