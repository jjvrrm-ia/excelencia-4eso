# Auditoría de identidad y separación de perfiles — 2027-01-02

## Alcance

Revisión estática de la rama experimental `experiment/forecast-validation-integration-2027-01-02`, el HTML y las migraciones versionadas en `main`. No se han ejecutado peticiones con cuentas reales ni se ha consultado ni modificado ningún proyecto Supabase. No se han creado membresías, cuentas, datos ni políticas.

## Hallazgos confirmados en el código inspeccionado

### 1. El selector de perfil es una selección de contexto local, no autenticación

En `Excelencia_4ESO.html`, el selector `#userSelect` llama a `switchUser(this.value)`. Esta función cambia `currentUser`, guarda `eso_active_user` en `localStorage` y carga claves locales cuyo sufijo deriva del nombre seleccionado. No verifica que la persona autenticada corresponda a Gema, Sofía o Javier.

Por tanto, el texto «Sesión activa de» y el selector no acreditan identidad. Los perfiles locales son espacios de datos separados por convención de claves, no fronteras de seguridad frente a alguien que controle el navegador.

### 2. La Edge Function autentica una sesión, pero no vincula el perfil solicitado a esa identidad

En `supabase/functions/ai-study/index.ts`, la función exige el encabezado Authorization y valida el usuario mediante `sb.auth.getUser()`. Después acepta `body.profile` si coincide con uno de los tres nombres permitidos. El nombre elegido se usa para obtener `profileGuidance` y orientar el texto enviado a Gemini.

No se comprueba que `userData.user.id` tenga una membresía explícita para el perfil indicado. En consecuencia, un usuario autenticado puede enviar el nombre de otro perfil y cambiar la orientación del prompt. En el código inspeccionado esto no concede por sí solo permisos administrativos ni acceso a datos privados: el perfil solo cambia el contexto de la respuesta de IA. Aun así, la interfaz no debe presentar esa selección como identidad verificada.

### 3. Las políticas SQL versionadas aíslan por cuenta Auth, no por miembro familiar

La migración `20261231104505_baseline_existing_project.sql` define `excelencia_profiles` con clave primaria `(user_id, profile_name)` y políticas RLS de SELECT/INSERT/UPDATE que comparan `auth.uid()` con `user_id`. La migración `20261231104534_secure_excelencia_profile_grants.sql` restringe los privilegios de tabla y vuelve a crear esas políticas usando `(select auth.uid()) = user_id`.

Esto sí expresa aislamiento entre UUIDs Auth distintos: una sesión solo debería leer o modificar filas cuyo `user_id` sea su propio UUID, siempre que las políticas descritas sean las efectivas en el proyecto correspondiente. Pero **no hay una regla de membresía por perfil**: un mismo usuario Auth puede insertar o actualizar una fila para cualquiera de los tres valores admitidos de `profile_name` bajo su propio `user_id`. Por ello, estas políticas no demuestran que Gema, Sofía y Javier tengan fronteras de acceso individuales. La separación actual es por cuenta Auth, no por persona familiar.

Importante: esta conclusión procede de migraciones del repositorio. No equivale a una consulta del estado RLS desplegado en producción o staging, y no certifica que las migraciones estén aplicadas en ambos proyectos.

### 4. La vinculación local de sincronización no es una autorización del servidor

El cliente guarda `eso_sync_owner_id_<perfil>` en localStorage y bloquea algunas operaciones si ese valor no coincide con `cloudUser.id`. Es una protección útil contra errores accidentales entre cuentas en ese navegador, pero localStorage es modificable por el usuario y no puede ser la autoridad de acceso.

Las operaciones de nube consultan `excelencia_profiles` filtrando por `profile_name`. El filtro no sustituye a RLS ni a una membresía verificada.

### 4. La membresía de biblioteca propuesta no está conectada todavía a los perfiles ni a la Edge Function

En la rama separada de la PR #60, la migración `202701010001_shared_academic_library.sql` define `excelencia_library_members` con `user_id`, `member_label`, `role` y `active`. La migración `20270102092000_enforce_profile_role_mapping.sql` restringe Javier a `admin` y Gema/Sofía a `member`. Las políticas de biblioteca consultan la membresía asociada a `auth.uid()`.

Es un modelo de membresía explícita útil para la biblioteca, pero esas migraciones están en otra rama/PR y no forman parte de la base de la PR #67. Además, el código de `ai-study` no consulta esa tabla y `excelencia_profiles` no tiene una relación declarada con ella en las migraciones inspeccionadas. Por tanto, no se puede asumir que la protección de la biblioteca proteja el resto de la app o las previsiones IA.

## Clasificación

- **Confirmado:** el perfil de UI es seleccionable y no está ligado a la identidad Auth.
- **Confirmado:** la Edge Function valida que exista un usuario autenticado.
- **Confirmado:** `body.profile` es un valor controlado por el cliente y no se contrasta con una membresía Auth.
- **Confirmado en las migraciones versionadas:** RLS compara `user_id` con `auth.uid()`; la política no limita los nombres de perfil permitidos a una membresía familiar concreta.
- **Confirmado en la rama separada de la PR #60:** existe un diseño de membresía explícita para la biblioteca, con rol de Javier admin y Gema/Sofía member; no está integrado en la base de la PR #67 ni conectado a `ai-study`.
- **No demostrado:** que las políticas SQL versionadas sean exactamente las políticas actualmente desplegadas. No se consultó Supabase.
- **No demostrado:** que una cuenta Auth pueda leer filas de otro UUID Auth; las políticas versionadas están diseñadas para impedirlo.
- **No demostrado:** el mapeo actual de UUID Auth a las personas familiares. No se deben crear esos vínculos sin autorización y verificación de identidad.

## Requisitos antes de tratar perfiles como identidades o habilitar permisos privados

1. Mantener `currentUser` como preferencia de interfaz, nunca como prueba de identidad.
2. Integrar un único mecanismo de membresía verificada para toda la app; la membresía de biblioteca no debe darse por válida para otros recursos sin conectar y probar esa autorización.
3. En servidor, resolver el perfil autorizado desde el UUID obtenido de la sesión verificada y una membresía explícita activa; no confiar en el nombre enviado por el cliente.
4. En RLS, autorizar lectura/escritura por UUID Auth y rol/membresía verificados, no solo por `profile_name` suministrado desde el navegador.
5. Mantener Javier como docente/administrador y Gema/Sofía como alumnas, pero no conceder esos roles por seleccionar sus nombres.
6. Probar con dos cuentas Auth de prueba aisladas: cada cuenta debe poder acceder solo a sus perfiles autorizados; las lecturas, escrituras, enumeraciones y cambios de perfil cruzados deben fallar. Incluir sesión ausente, expirada y cambio de cuenta.
7. No provisionar membresías reales, modificar RLS ni tocar producción como parte de esta auditoría.

## Próxima prueba segura

Crear un test automatizado de la Edge Function con identidad Auth simulada y perfiles manipulados, que documente que el comportamiento actual permite cambiar únicamente la orientación de prompt y no ejecuta operaciones privilegiadas. La prueba de aislamiento real de `excelencia_profiles` requiere un entorno de staging con dos identidades Auth de prueba; no debe confundirse con un mock ni ejecutarse con cuentas familiares reales.

## Estado

Hallazgo documentado para seguimiento. No se ha cambiado el HTML, no se ha cambiado Supabase y no se ha desplegado nada.
