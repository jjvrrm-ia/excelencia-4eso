# Biblioteca académica compartida — EXCELENCIA

## Objetivo

Un repositorio único para Gema, Sofía y Javier, independiente de los horarios y de los datos personales sincronizados por perfil. La interfaz se encuentra en la versión 3.11, en la pestaña **Biblioteca académica**.

## Modelo de confianza

- El inicio de sesión de Supabase identifica una cuenta; seleccionar Gema, Sofía o Javier en la app NO concede permisos.
- El acceso real se concede mediante filas explícitas en `public.excelencia_library_members`.
- La migración `20270102092000_enforce_profile_role_mapping.sql` impone en base de datos que Javier tenga `role='admin'` y Gema/Sofía `role='member'`; el selector de perfil nunca concede ese rol.
- La rama de revisión añade una pantalla de moderación básica: el rol `admin` puede aprobar o rechazar documentos pendientes. La autorización se valida en RLS, no solo en la interfaz.
- Solo se deben dar de alta los tres UUID de Auth confirmados por el titular. No se admiten altas desde la propia app.
- Los documentos nuevos se crean con estado `pending`. Solo su autor y los administradores activos pueden verlos mientras estén pendientes o rechazados; todos los miembros activos pueden verlos cuando se marcan `verified`. La etiqueta de procedencia «Profesorado / centro» es una declaración de quien aporta el documento, no una verificación automática.
- No hay permisos generales de UPDATE ni DELETE para usuarios autenticados. Una política limitada concede a administradores activos UPDATE solo de `review_status`, `reviewed_by`, `reviewed_at` y `review_note`, únicamente sobre documentos pendientes. Las versiones nuevas se añaden como documentos nuevos y enlazan con `replaces_document_id`.
- El bucket `excelencia-biblioteca` es privado. Los enlaces firmados duran 60 segundos.
- El repositorio público GitHub Pages contiene solo la interfaz, nunca los archivos académicos ni credenciales secretas.

## Archivos

- Migración base: `supabase/migrations/202701010001_shared_academic_library.sql`
- Índices de claves foráneas: `supabase/migrations/202701010002_shared_library_foreign_key_indexes.sql`
- Vinculación de ruta con autor e ID de documento: `supabase/migrations/20270102063255_bind_library_path_to_document.sql`
- Revisión administrativa de documentos: `supabase/migrations/20270102090000_library_admin_review_policy.sql`
- Visibilidad según estado de revisión: `supabase/migrations/20270102091000_library_review_visibility.sql`
- Correspondencia obligatoria entre perfil y rol: `supabase/migrations/20270102092000_enforce_profile_role_mapping.sql`
- Interfaz: `Excelencia_4ESO.html`
- El límite de la interfaz y del bucket es 20 MB por archivo.

## Activación segura — NO EJECUTAR TODAVÍA EN PRODUCCIÓN

1. Revisar la migración en una instancia Supabase aislada o proyecto de pruebas.
2. Confirmar con el administrador de las cuentas cuáles son las tres cuentas Auth exactas que corresponden a Gema, Sofía y Javier. No inferirlas de los nombres visibles.
3. Aplicar las tres migraciones versionadas, en orden, solo en el entorno de pruebas. La tercera exige que `storage_path` siga exactamente el patrón `<uploaded_by>/<document_id>/<filename>` y limita el nombre de archivo a 100 caracteres seguros.
4. Insertar las tres membresías desde un canal administrativo seguro, con sus UUID reales y etiquetas correctas. Javier debe tener `role='admin'`; Gema y Sofía, `role='member'`. No guardar claves service-role en el HTML, GitHub, navegador ni conversaciones.
5. Comprobar con tres sesiones de prueba: miembro A/B/C puede listar, descargar y aportar; una cuarta cuenta no puede leer ni subir; un miembro desactivado no puede acceder.
6. Verificar que Storage es privado, que un usuario no puede leer rutas ajenas sin ser miembro, que los objetos huérfanos sin metadatos no se pueden leer, que cada ruta coincide con el autor y el ID del documento, que no hay UPDATE/DELETE y que el límite de tamaño se aplica.
7. Probar carga, fallo de inserción y limpieza administrativa de posibles objetos huérfanos.
8. Solo después, solicitar autorización separada para desplegar migración y activar el módulo con cuentas reales.

## Normas de catalogación

- Curso académico obligatorio, asignatura, título, tipo de material y procedencia obligatorios.
- Evaluación y unidad se completan cuando se conozcan.
- Distinguir programación/criterios oficiales, apuntes, ejercicios, exámenes de práctica, presentaciones y material externo/IA.
- No mezclar años lectivos. Si un PDF contiene varias materias o cursos, dividirlo en documentos lógicos y registrar páginas de origen.
- Conservar el original. Una corrección o actualización se incorpora como nueva versión, nunca se sobrescribe silenciosamente.
- La revisión de un documento debe distinguir «pendiente», «verificado por revisión interna» y «no aprobado». No llamar «oficial» a un documento solo porque su autor seleccionó esa procedencia.
- No subir datos personales innecesarios, listas de alumnos, notas identificables ni información privada de terceros.
- La extensión y el MIME declarados por el navegador no demuestran el contenido real del archivo. Todo archivo debe tratarse como entrada no confiable; no ejecutar macros ni automatizaciones y no enviarlo a RAG/IA hasta disponer de validación de contenido y extracción aislada.

## Limitaciones conocidas de esta primera interfaz

- La interfaz de la rama de revisión añade controles para que el administrador activo apruebe o rechace documentos pendientes. La política RLS limita la actualización a los campos de revisión y exige que `reviewed_by` coincida con `auth.uid()`. La interfaz también bloquea la consulta si la sesión no tiene una membresía activa.
- Las migraciones están aplicadas únicamente en `excelencia-staging`, un proyecto de pruebas. No están desplegadas en producción y las membresías de prueba/reales no están provisionadas. Por tanto, el módulo debe fallar de forma cerrada y no permitir acceso.
- La biblioteca aún no alimenta el buscador/IA. La integración RAG se diseñará después de inventariar, revisar y extraer los documentos; las respuestas deberán citar el documento y páginas de origen.
- Si se sube el objeto a Storage pero falla la inserción de metadatos, puede quedar un objeto huérfano. Se debe revisar y limpiar desde un canal administrativo, no repetir la carga indiscriminadamente.
