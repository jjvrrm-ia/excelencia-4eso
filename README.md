# EXCELENCIA · 4.º ESO

Aplicación de estudio con perfiles independientes para Gema, Sofía y Javier. La aplicación conserva horarios individuales y permite guardar apuntes, resúmenes, preguntas, exámenes y previsiones.

## Proyecto Supabase existente

EXCELENCIA ya dispone de un proyecto Supabase existente. **No crees otro proyecto para continuar el trabajo diario y no ejecutes `supabase/schema.sql` contra el proyecto existente.** Ese archivo es un esquema inicial, no una migración de actualización.

Las migraciones versionadas que documentan la línea base y los ajustes de seguridad del proyecto existente están en `supabase/migrations/`. No reescribas ni vuelvas a aplicar manualmente migraciones ya aplicadas. Cualquier cambio de base de datos debe prepararse como una nueva migración, revisarse y probarse en un entorno aislado antes de solicitar autorización para aplicarlo.

En la aplicación, la configuración de nube utiliza:
- Project URL del proyecto Supabase existente.
- Clave pública anon/publishable correspondiente.
- Inicio de sesión mediante enlace enviado al correo.

La clave pública no sustituye a una clave secreta. **Nunca introduzcas `service_role`, claves secretas ni tokens privados en la aplicación, el HTML, GitHub o capturas de pantalla.**

La URL de retorno de autenticación de la versión estable es:

`https://jjvrrm-ia.github.io/excelencia-4eso/Excelencia_4ESO.html`

## Guía didáctica por asignatura

La guía de fuentes, cursos y límites curriculares está en [`docs/SUBJECT-GUIDANCE.md`](docs/SUBJECT-GUIDANCE.md). Distingue la documentación 2026-27 de referencias 2025-26/25-26 y de materiales sin fecha. La IA prioriza los apuntes y no debe presentar criterios antiguos como vigentes. La documentación privada del Aula Virtual de EducaMadrid sigue pendiente de incorporación.

## IA y Gemini

La función `ai-study` valida la sesión del usuario y llama a Gemini desde el servidor. La clave `GEMINI_API_KEY` debe permanecer exclusivamente como secreto del servidor de Supabase. No se guarda en el navegador.

El texto y las fotografías enviados para analizar apuntes, así como los fragmentos de resúmenes guardados que se utilicen en previsiones, se transmiten a Gemini. Evita incluir nombres completos, datos personales o información que no sea necesaria.

No despliegues una versión experimental de `ai-study` ni cambies sus secretos como parte de una prueba de la aplicación. La función modificada en ramas de trabajo no se considera desplegada hasta que exista una autorización y una verificación independiente.

## Sincronización y perfiles

- Cada perfil se guarda por separado y queda vinculado a la cuenta de nube que lo sincroniza.
- La política RLS limita el acceso a las filas cuyo propietario es el usuario autenticado.
- La sincronización se detiene si la cuenta no coincide, los datos no superan la validación, el horario local no se ha revisado o el horario remoto difiere del local confirmado.
- Los conflictos no se resuelven automáticamente: se conservan los datos locales y se requiere revisión.
- Los cambios locales se marcan como pendientes hasta confirmar la versión remota.

Antes de restaurar una copia de seguridad, descarga una copia del estado actual. La restauración trata el archivo como una instantánea completa de EXCELENCIA y no importa claves ajenas a la aplicación.

## Alcance de las pruebas

Las pruebas automatizadas de las ramas de trabajo incluyen validaciones estáticas y escenarios simulados de sincronización, restauración, perfiles, entradas y respuestas de IA. **No equivalen a una prueba real de navegador ni a una sincronización de extremo a extremo con Supabase.** La sincronización real con los tres perfiles y los distintos dispositivos debe verificarse por separado antes de considerar una promoción.

No ejecutes scripts SQL, migraciones, despliegues ni cambios de secretos para intentar corregir un fallo de la aplicación sin una revisión específica y autorización expresa.
