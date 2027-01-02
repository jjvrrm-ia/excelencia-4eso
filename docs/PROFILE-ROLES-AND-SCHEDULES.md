# Roles y horarios independientes de EXCELENCIA

## Roles del proyecto

- **Gema Recio:** alumna de 4.º ESO.
- **Sofía Recio:** alumna de 4.º ESO.
- **Javier Recio:** docente y administrador del proyecto; no es alumno de 4.º ESO.

Los rótulos visibles en la interfaz son descriptivos. No conceden permisos de nube. Los permisos de biblioteca se determinan exclusivamente mediante Supabase Auth y la membresía activa; Javier debe ser el único perfil con rol administrativo, y la base de datos debe rechazar cualquier asignación incompatible.

## Tratamiento de horarios y agendas

- Cada perfil mantiene un horario/agenda independiente. Las claves locales existentes no deben mezclarse ni sobrescribirse entre perfiles.
- El horario de Javier es una agenda independiente del docente/administrador. Que aparezcan nombres de asignaturas de 4.º ESO en un archivo de estado o en su agenda no demuestra que Javier sea alumno.
- Los archivos JSON históricos de estado o copia de seguridad son fotografías de una fecha concreta, no una fuente autoritativa para reemplazar los datos locales actuales.
- No importar ni restaurar automáticamente horarios históricos. Cualquier revisión muestra el horario actual y el histórico por separado; solo el actual puede confirmarse para sincronización.
- La sincronización debe detenerse si el horario remoto difiere del horario local confirmado. Nunca resolver un conflicto sobrescribiendo automáticamente uno de los dos.
- Las fechas de exámenes de Gema y Sofía son datos individuales y deben mantenerse separadas de la agenda docente de Javier.
- Una nota de planificación antigua menciona `ERASMUS PARIS` como materia adicional de Gema y `INGLÉS B2 – EOI` como común a los tres perfiles. Son referencias históricas, no asignaciones actuales confirmadas. Mantener `ERASMUS PARIS` solo en el perfil de Gema si el horario vigente lo confirma; no tratar a Javier como alumno ni asignarle tareas de B2 como estudiante.

## Seguridad de la biblioteca

- El selector de perfil no autentica a nadie ni concede permisos.
- Gema y Sofía son miembros; Javier es administrador.
- Los documentos pendientes/rechazados solo son visibles para su autor y administradores activos.
- Los documentos verificados pueden compartirse con miembros activos.
- Ningún documento se incorpora automáticamente a prompts o RAG por el mero hecho de estar almacenado.
