const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('Excelencia_4ESO.html', 'utf8');
const migration = fs.readFileSync('supabase/migrations/202701010001_shared_academic_library.sql', 'utf8');
const reviewMigration = fs.readFileSync('supabase/migrations/20270102090000_library_admin_review_policy.sql', 'utf8');
const visibilityMigration = fs.readFileSync('supabase/migrations/20270102091000_library_review_visibility.sql', 'utf8');
const roleMigration = fs.readFileSync('supabase/migrations/20270102092000_enforce_profile_role_mapping.sql', 'utf8');

test('la biblioteca está versionada y no altera los espacios por perfil', () => {
  assert.match(html, /APP_VERSION = '3\.11'/);
  assert.match(html, /id="tab-biblioteca"/);
  assert.match(html, /id="view-biblioteca"/);
  assert.match(html, /if\(tabId==='biblioteca'\) loadLibraryDocuments\(\)/);
  assert.match(html, /function userKey\(base\)/);
  assert.match(html, /const LIBRARY_BUCKET='excelencia-biblioteca'/);
});

test('la interfaz usa autenticación, no el selector de perfil, como permiso', () => {
  assert.match(html, /if\(!supabaseClient\|\|!cloudUser\)/);
  assert.match(html, /supabaseClient\.from\('excelencia_library_documents'\)/);
  assert.match(html, /createSignedUrl\([^,]+,60\)/);
  assert.doesNotMatch(html, /publicUrl\(/);
});

test('la carga valida tamaño y extensión y no sobrescribe objetos', () => {
  assert.match(html, /LIBRARY_MAX_BYTES=20\*1024\*1024/);
  assert.match(html, /LIBRARY_ALLOWED_EXTENSIONS/);
  assert.match(html, /upsert:false/);
  assert.match(migration, /review_status text not null default 'pending'/);
  assert.ok(migration.includes('grant select, insert on public.excelencia_library_documents to authenticated'));
  assert.ok(migration.includes('revoke all on public.excelencia_library_documents from public, anon, authenticated'));
  assert.doesNotMatch(html, /excelencia_library_documents'\)\.upsert/);
});

test('la migración usa membresías explícitas y bucket privado', () => {
  assert.match(migration, /create table if not exists public\.excelencia_library_members/);
  assert.match(migration, /using \(exists \(/);
  assert.match(migration, /public = false/);
  assert.match(migration, /review_status text not null default 'pending'/);
  assert.match(migration, /storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
  assert.doesNotMatch(migration, /for delete to authenticated/i);
  assert.doesNotMatch(migration, /for update to authenticated/i);
  assert.doesNotMatch(migration, /insert into public\.excelencia_library_members/i);
});

test('la revisión requiere membresía activa y rol admin tanto en interfaz como en RLS', () => {
  assert.match(html, /membership\.data\?\.active!==true/);
  assert.match(html, /membership\.data\.role==='admin'/);
  assert.match(html, /async function reviewLibraryDocument/);
  assert.match(reviewMigration, /grant update \(review_status, reviewed_by, reviewed_at, review_note\)/);
  assert.match(reviewMigration, /review_status = 'pending'/);
  assert.match(reviewMigration, /m\.active = true/);
  assert.match(reviewMigration, /m\.role = 'admin'/);
  assert.match(reviewMigration, /reviewed_by = \(select auth\.uid\(\)\)/);
  assert.match(reviewMigration, /review_status in \('verified','rejected'\)/);
});

test('la interfaz explica correctamente por qué un miembro puede no ver documentos pendientes', () => {
  assert.match(html, /No hay documentos disponibles para esta cuenta/);
  assert.match(html, /Los pendientes o rechazados solo son visibles para su autor y administradores/);
});

test('la base de datos fija a Javier como admin y a Gema/Sofía como miembros', () => {
  assert.match(roleMigration, /member_label = 'JAVIER RECIO' and role = 'admin'/);
  assert.match(roleMigration, /member_label in \('GEMA RECIO','SOFÍA RECIO'\) and role = 'member'/);
  assert.match(roleMigration, /excelencia_library_members_profile_role_check/);
});

test('solo documentos verificados son visibles para todos los miembros', () => {
  assert.match(visibilityMigration, /review_status = 'verified'/);
  assert.match(visibilityMigration, /uploaded_by = \(select auth\.uid\(\)\)/);
  assert.match(visibilityMigration, /admin_member\.role = 'admin'/);
  assert.match(visibilityMigration, /Members can read verified documents/);
  assert.match(visibilityMigration, /Members can read verified files/);
});

test('la sintaxis de todos los bloques JavaScript inline es válida', () => {
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  let checked = 0;
  for (let i = 0; i < blocks.length; i++) {
    const attrs = blocks[i][1] || '';
    const source = blocks[i][2] || '';
    if (/\bsrc\s*=/.test(attrs) || !source.trim()) continue;
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase();
    if (type && !/(javascript|ecmascript|module)/.test(type)) continue;
    new vm.Script(source, { filename: 'Excelencia_4ESO.html:inline-' + (i + 1) });
    checked++;
  }
  assert.ok(checked > 0);
});
