# Protocolo de sincronización EXCELENCIA

## Estado

Propuesta aislada en revisión. No está desplegada ni probada contra Supabase real. La sincronización es manual y solo se inicia desde el botón explícito de la aplicación actual.

## Principio

No se decide qué copia gana comparando los relojes de dos dispositivos. Cada perfil conserva la última versión remota que ese dispositivo ha leído o escrito. Una actualización remota solo se acepta si la versión que se leyó sigue siendo la versión actual al escribir (compare-and-set).

Si la aplicación no puede demostrar que una operación es segura, se detiene y conserva los datos locales.

## Metadatos locales por perfil

Las claves usan el sufijo del perfil (gema_recio, sof_a_recio, javier_recio):

| Clave | Significado |
|---|---|
| eso_sync_remote_version_<perfil> | Valor exacto de updated_at remoto que el dispositivo conoce. |
| eso_sync_dirty_<perfil> | true si hay cambios locales pendientes de subir. |
| eso_sync_change_seq_<perfil> | Contador local que aumenta con cada edición para detectar cambios durante una petición. |
| eso_sync_owner_id_<perfil> | ID de la cuenta Supabase a la que se vinculó ese perfil local. |
| eso_sync_updated_at_<perfil> | Marca temporal local informativa; no se usa para decidir qué dispositivo gana. |

Estos metadatos son locales y deben incluirse en las copias de seguridad. No contienen claves secretas.

## Decisiones

| Estado observado | Acción |
|---|---|
| Hay fila remota y no hay datos locales ni referencia previa | Descargar la fila remota. |
| Hay datos locales sin referencia remota conocida | Detenerse: requiere revisión manual. |
| La versión remota coincide con la referencia y hay cambios locales | Subir mediante actualización condicional. |
| La versión remota coincide y no hay cambios locales | No hacer nada. |
| La versión remota cambió y el perfil local está limpio | Descargar la versión remota. |
| La versión remota cambió y hay cambios locales | Conflicto: conservar ambas copias y detenerse. |
| No hay fila remota y hay cambios locales marcados | Crear mediante INSERT. |
| No hay fila remota pero sí referencia previa | Conflicto: no recrear automáticamente. |

La actualización usa filtros por propietario, perfil y updated_at exacto. Si no se devuelve una fila actualizada, se considera conflicto. No se usa UPSERT.

## Ediciones y cambios de perfil

- Las ediciones del horario, exámenes, archivo y previsiones marcan el perfil como pendiente y aumentan la secuencia.
- Cambiar de perfil o iniciar sesión no inicia sincronización automática.
- Mientras una petición está en curso, se comprueban de nuevo el perfil, la cuenta, la instancia de cliente, la marca temporal y la secuencia. Si algo cambió, no se aplica una respuesta obsoleta.
- La versión anterior conserva la edición local, marca los cambios como pendientes y no puede escribir en Supabase.

## Copias y restauración

Las copias conservan los metadatos de sincronización y la copia histórica de reparación de horarios. La restauración:
- valida la estructura antes de escribir;
- conserva perfiles y claves no incluidos;
- marca los perfiles restaurados como pendientes;
- aumenta la secuencia de edición;
- intenta revertir las escrituras si localStorage falla.

La copia histórica de reparación no se aplica automáticamente. Si existe, se debe revisar expresamente antes de sincronizar.

## Migración pendiente para perfiles existentes

Los perfiles locales creados antes de este protocolo pueden no tener una versión remota de referencia. Se detienen deliberadamente, incluso si hay una fila remota. No se debe asignar una referencia por intuición ni subir la copia local automáticamente.

Antes de habilitar el protocolo en producción se necesita:
1. un proyecto Supabase de pruebas separado, con RLS equivalente;
2. cuentas y perfiles de prueba sin datos personales;
3. comparar manualmente cada copia local y remota y guardar una copia de ambas;
4. documentar la resolución elegida para cada perfil;
5. comprobar INSERT, descarga, actualización CAS, conflicto concurrente, cambio de cuenta y rollback;
6. revisar las políticas RLS desplegadas y la compatibilidad con los datos existentes;
7. autorización explícita antes de migrar datos reales o desplegar.

## Límites de verificación

Las pruebas automatizadas simulan Supabase y localStorage. Verifican las decisiones, los filtros CAS, la detección de concurrencia y la restauración, pero no demuestran que la configuración RLS desplegada sea correcta ni que la sincronización real entre dispositivos funcione. Esa prueba sigue pendiente y no debe darse por realizada.
