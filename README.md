# EXCELENCIA · 4.º ESO

Aplicación de estudio con perfiles independientes para Gema, Sofía y Javier. Conserva horarios individuales y permite guardar apuntes, resúmenes, preguntas, exámenes y previsiones.

## Aplicación estable

La versión estable publicada se encuentra en:

`https://jjvrrm-ia.github.io/excelencia-4eso/Excelencia_4ESO.html`

## Proyecto Supabase existente

EXCELENCIA ya utiliza un proyecto Supabase existente. **No crees otro proyecto para continuar el uso diario y no ejecutes `supabase/schema.sql` contra el proyecto existente.** Ese archivo es un esquema inicial, no una migración de actualización.

La aplicación utiliza la URL del proyecto y una clave pública anon/publishable en el cliente. Las claves secretas, `service_role`, tokens privados y la clave Gemini deben permanecer exclusivamente en el servidor; nunca deben incluirse en el HTML, GitHub ni capturas.

La autenticación se realiza mediante enlace de acceso enviado al correo. La sincronización existente debe conservar los perfiles y sus horarios independientes. No se debe cambiar el esquema, las políticas RLS, los secretos ni desplegar funciones de IA sin una revisión específica y autorización expresa.

La función de IA llama a Gemini desde el servidor. El texto y las fotografías enviados para análisis, así como los fragmentos de resúmenes utilizados en previsiones, pueden enviarse a Gemini. Evita incluir nombres completos, datos personales o información innecesaria.

## Sincronización segura

El diseño del protocolo por versión remota, sus metadatos y los requisitos de migración están documentados en [docs/SYNC-PROTOCOL.md](docs/SYNC-PROTOCOL.md). La propuesta está en revisión: no está desplegada ni se ha probado contra Supabase real.

La especificación de revisión guiada de perfiles heredados está en [docs/PROFILE-SYNC-MIGRATION-REVIEW.md](docs/PROFILE-SYNC-MIGRATION-REVIEW.md). Define controles y pruebas obligatorias, pero no implementa ni activa la migración.

## Guía didáctica por asignatura

La guía de fuentes, cursos y límites curriculares está en [`docs/SUBJECT-GUIDANCE.md`](docs/SUBJECT-GUIDANCE.md). Prioriza los apuntes reales del día, diferencia las referencias antiguas de las actuales y no inventa temario ni criterios de evaluación.

## Estado de consolidación

Las mejoras se preparan en ramas aisladas desde la versión estable. Las pruebas automatizadas o simuladas no equivalen a una prueba real de navegador, de sincronización con Supabase ni de generación con Gemini. La integración, la fusión y el despliegue se revisan por separado.

Sigue pendiente incorporar las programaciones, guías, materiales e instrucciones docentes actuales del Aula Virtual de EducaMadrid cuando estén disponibles. No se considerarán revisadas ni integradas hasta recibirlas y analizarlas.
