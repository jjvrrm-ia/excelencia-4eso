# Auditoría de identidad y separación de perfiles — 2027-01-02

## Alcance

Revisión estática de la rama experimental `experiment/forecast-validation-integration-2027-01-02`. No se han ejecutado peticiones con cuentas reales ni se ha consultado o modificado Supabase. No se han creado membresías, cuentas, datos ni políticas.

## Hallazgos confirmados en el código inspeccionado

### 1. El selector de perfil es una selección de contexto local, no autenticación

En `Excelencia_4ESO.html`, el selector `#userSelect` llama a `switchUser(this.value)`. Esta función cambia `currentUser`, guarda `eso_active_user` en `localStorage` y carga claves locales cuyo sufijo deriva del nombre seleccionado. No verifica que la persona autenticada corresponda a Gema, Sofía o Javier.

Por tanto, el texto «Sesión activa de» y el selector no acreditan identidad. Los perfiles locales son espacios de datos separados por convención de claves, no fronteras de seguridad frente a alguien que controle el navegador.

### 2. La Edge Function autentica una sesión, pero no vincula el perfil solicitado a esa identidad

En `supabase/functions/ai-study/index.ts`, la función exige el encabezado Authorization y valida el usuario mediante `sb.auth.getUser()`. Después acepta `body.profile` si coincide con uno de los tres nombres permitidos. El nombre elegido se usa para obtener `profileGuidance` y orientar el texto enviado a Gemini.

No se comprueba que `userData.user.id` tenga una membresía explícita para el perfil indicado. En consecuencia, un usuario autenticado podría enviar el nombre de otro perfil y obtener la orientación de prompt asociada a ese nombre. En el código inspeccionado esto no concede por sí solo permisos administrativos ni acceso a datos privados: el perfil solo cambia el contexto de la respuesta de IA. Aun así, la interfaz no debe presentar esa selección como identidad verificada.

### 3. La vinculación local de sincronización no es una autorización del servidor

El cliente guarda `eso_sync_owner_id_<perfil>` en localStorage y bloquea algunas operaciones si ese valor no coincide con `cloudUser.id`. Es una protección útil contra errores accidentales entre cuentas en ese navegador, pero localStorage es modificable por el usuario y no puede ser la autoridad de acceso.

Las operaciones de nube consultan la tabla `excelencia_profiles` filtrando por `profile_name`. La revisión estática aquí no ha establecido de forma suficiente las políticas RLS vigentes de esa tabla ni su relación con UUIDs Auth y membresías verificadas. No se debe inferir aislamiento por perfil solo porque la consulta lleve un filtro de nombre o porque el cliente compruebe un owner ID local.

## Clasificación

- **Confirmado:** el perfil de UI es seleccionable y no está ligado criptográficamente a la sesión.
- **Confirmado:** la Edge Function valida que exista un usuario autenticado.
- **Confirmado:** `body.profile` es un valor controlado por el cliente y no se contrasta con una membresía Auth.
- **No demostrado:** que un usuario pueda leer o escribir los datos remotos de otro perfil. Para afirmarlo o descartarlo hay que verificar las políticas RLS desplegadas y realizar pruebas negativas con dos usuarios Auth aislados.
- **No demostrado:** el mapeo actual de UUID Auth a los perfiles familiares. No se deben crear esos vínculos sin autorización y verificación de identidad.

## Requisitos antes de tratar perfiles como identidades o habilitar permisos privados

1. Mantener `currentUser` como preferencia de interfaz, nunca como prueba de identidad.
2. En servidor, resolver el perfil autorizado desde el UUID obtenido de la sesión verificada y una membresía explícita activa; no confiar en el nombre enviado por el cliente.
3. En RLS, autorizar lectura/escritura por UUID Auth y rol/membresía verificados, no por `profile_name` suministrado desde el navegador.
4. Mantener Javier como docente/administrador y Gema/Sofía como alumnas, pero no conceder esos roles por seleccionar sus nombres.
5. Probar con dos cuentas de prueba aisladas: cada cuenta debe poder acceder solo a sus perfiles autorizados; las lecturas, escrituras, enumeraciones y cambios de perfil cruzados deben fallar. Incluir sesión ausente, expirada y cambio de cuenta.
6. No provisionar membresías reales, modificar RLS ni tocar producción como parte de esta auditoría.

## Próxima prueba segura

Crear un test automatizado de la Edge Function con identidad Auth simulada y perfiles manipulados, que documente que el comportamiento actual permite cambiar únicamente la orientación de prompt y no ejecuta operaciones privilegiadas. La prueba de aislamiento real de `excelencia_profiles` requiere un entorno de staging con dos identidades Auth de prueba; no debe confundirse con un mock ni ejecutarse con cuentas familiares reales.

## Estado

Hallazgo documentado para seguimiento. No se ha cambiado el HTML, no se ha cambiado Supabase y no se ha desplegado nada.
