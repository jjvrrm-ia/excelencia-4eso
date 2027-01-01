# Revisión y migración segura de perfiles locales existentes

## Estado

Especificación de producto y seguridad para una futura interfaz. **No implementa ni activa la migración**, no escribe en Supabase y no cambia datos locales. Depende del protocolo descrito en [SYNC-PROTOCOL.md](./SYNC-PROTOCOL.md).

## Problema que resuelve

Los perfiles creados antes del protocolo pueden contener horarios, exámenes, archivo y previsiones locales, pero no disponer de una versión remota de referencia. El protocolo los bloquea deliberadamente. No es seguro interpretar «sin baseline» como «subir local» ni como «descargar remoto»: cualquiera de las dos decisiones podría destruir la única copia válida.

## Principios obligatorios

1. **No resolver por defecto.** Abrir la pantalla de revisión nunca modifica localStorage ni Supabase.
2. **No comparar relojes de dispositivos.** Fechas locales, fechas de archivos y timestamps de creación no prueban qué contenido es más reciente.
3. **No mezclar perfiles.** Gema, Sofía y Javier se revisan y vinculan de uno en uno. Nunca se copia un horario de un perfil a otro.
4. **No mostrar datos de otro propietario.** La consulta remota debe seguir limitada por RLS y la cuenta autenticada.
5. **No borrar para reparar.** Los datos locales originales y cualquier copia histórica de reparación se conservan hasta completar la revisión.
6. **No usar UPSERT.** La escritura remota debe mantener INSERT para crear y compare-and-set sobre el updated_at leído para actualizar.
7. **Cancelar ante incertidumbre.** Si cambia el usuario, la sesión, el perfil, la configuración, la secuencia local o la versión remota, se cancela y se vuelve a leer.

## Flujo propuesto

### 1. Diagnóstico de solo lectura

La pantalla identifica el perfil seleccionado y muestra:
- estado local: vacío / datos presentes / datos no válidos;
- baseline remoto conocido: sí / no;
- cuenta propietaria local: vinculada / sin vínculo / cuenta distinta;
- estado pendiente: sí / no / metadato incoherente;
- copia histórica de reparación: ausente / pendiente de revisión / revisada para el contenido exacto;
- resultado de la consulta remota: fila existente / no existe / error / no autorizado;
- validez estructural de ambas copias.

No mostrar el payload completo en una tarjeta compacta ni exponer datos de otro perfil. La pantalla debe permitir exportar una copia local antes de cualquier decisión.

### 2. Copias de seguridad previas

Antes de habilitar una elección:
- generar una copia local descargable con la exportación de backup ya validada;
- conservar sin cambios la fila remota y su updated_at;
- indicar claramente fecha/hora de exportación como dato informativo, no como criterio para elegir ganador;
- pedir al usuario que guarde ambas copias fuera del navegador;
- si la exportación local falla, bloquear todas las acciones de migración.

No se necesita descargar la fila remota si la consulta falla o RLS no autoriza la lectura. En ese caso no se ofrece ninguna opción de sobrescritura.

### 3. Decisiones permitidas

| Estado confirmado | Opción permitida |
|---|---|
| Local con datos, remoto existente, sin baseline | Revisar ambas copias y elegir explícitamente conservar local o descargar remoto. |
| Local vacío, remoto existente, sin baseline | Descargar remoto tras confirmación. |
| Local con datos, remoto inexistente, sin baseline | Crear remoto desde local mediante INSERT tras confirmación y copia local. |
| Local y remoto vacíos | No crear una fila vacía; finalizar sin cambios. |
| Remoto inaccesible, inválido o RLS deniega | Cancelar; no inferir ausencia de fila. |
| Propietario local distinto de la cuenta actual | Cancelar; nunca reasignar automáticamente. |
| Datos locales inválidos o metadatos incoherentes | Solo exportación/rescate; no sincronizar ni sobrescribir. |
| Copia histórica de reparación pendiente | Bloquear hasta revisión explícita de esa copia; nunca restaurarla automáticamente. |

La elección «conservar local» solo puede crear la fila si se ha confirmado que no existe una fila remota. Si ya existe, requiere una operación de reemplazo protegida por compare-and-set y una confirmación específica que identifique el perfil y la versión remota exacta. La implementación puede optar por no ofrecer reemplazo y exigir una resolución asistida fuera de línea; nunca debe convertir esta opción en una actualización ciega.

### 4. Confirmación final y ejecución

La confirmación debe nombrar:
- perfil exacto;
- cuenta autenticada;
- copia elegida (local o remota);
- versión remota observada, o «no existe fila»;
- efecto concreto (descargar, INSERT o CAS);
- advertencia de que los cambios no elegidos permanecerán solo en las copias descargadas.

Justo antes de ejecutar, volver a consultar el estado remoto y comparar el updated_at exacto con el observado durante la revisión. Si cambió, cancelar y pedir repetir la revisión. Para INSERT, manejar la restricción única como conflicto; no convertir el error en UPSERT.

### 5. Confirmación y recuperación

- Tras descarga, validar el payload completo antes de escribir localmente y usar el mecanismo transaccional/rollback de restauración.
- Tras INSERT/CAS, exigir exactamente una fila devuelta y timestamp válido.
- Si la respuesta se pierde o no se puede confirmar, mantener el perfil como pendiente y volver a consultar; nunca repetir a ciegas una escritura.
- Si hay una edición local durante la petición, conservarla y mantener dirty=true.
- No marcar baseline ni dirty=false hasta verificar que la versión remota corresponde exactamente al contenido enviado/aplicado.
- Mostrar resultado verificable y conservar las copias previas.

## Estados de interfaz mínimos

- «Revisión necesaria»: no se ha cambiado nada.
- «Copias guardadas»: local exportado y versión remota identificada.
- «Conflicto remoto»: la versión cambió durante la revisión; volver a empezar.
- «Migración completada»: solo tras confirmación verificable de lectura/escritura.
- «No se pudo confirmar»: conservar pendiente y no repetir automáticamente.
- «Datos locales inválidos»: permitir exportar el raw para rescate; no parsear y reescribir encima.

## Pruebas necesarias antes de implementar

### Pruebas unitarias
- matriz completa de estados de la tabla anterior;
- cancelación sin escrituras;
- rechazo de payload local/remoto inválido;
- cuenta distinta y perfil cambiado;
- cambio de change-seq durante la revisión;
- versión remota cambiada entre revisión y confirmación;
- INSERT con fila creada concurrentemente;
- CAS que devuelve cero filas;
- error de red tras envío y respuesta no confirmada;
- rollback local ante fallo de escritura;
- preservación de horarios personalizados independientes.

### Integración en Supabase de pruebas
Usar un proyecto separado con RLS equivalente y cuentas de prueba. Verificar lectura, INSERT, CAS, restricciones únicas, propietario incorrecto, concurrencia y pérdida de respuesta. No usar perfiles reales ni secretos de producción.

### Criterios de aceptación
- Cero escrituras antes de confirmación explícita.
- Ninguna elección automática basada en timestamps locales.
- Ninguna ruta UPSERT.
- Ningún cambio cruzado entre Gema, Sofía y Javier.
- Cada operación de escritura queda protegida por propietario, perfil y versión.
- El usuario puede cancelar en cualquier punto sin perder datos.
- Una migración solo se declara completada con confirmación remota verificable.

## Fuera de alcance

Este documento no implementa componentes UI, exportación remota, nuevas tablas, cambios RLS, migración automática, sincronización en segundo plano ni despliegue. Tampoco demuestra que la configuración Supabase actual cumpla estos requisitos.
