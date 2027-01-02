# Diseño de vinculación Auth–perfil para EXCELENCIA — propuesta no aplicada

## Estado

Documento de diseño. No contiene UUID, correo, secreto ni dato personal. No modifica SQL, HTML, Supabase ni permisos. Requiere revisión y autorización antes de convertirse en migración o cambio funcional.

## Modelo que ya existe en ramas separadas

- `excelencia_profiles`: filas con `user_id`, `profile_name`, `payload`; las políticas versionadas actualmente comparan `auth.uid()` con `user_id`, pero no restringen qué `profile_name` puede usar ese UUID.
- `excelencia_library_members` (propuesta en PR #57/#60): una fila por UUID Auth, `member_label` único, `role` y `active`. La restricción de rol propuesta asigna Javier=admin y Gema/Sofía=member.
- `ai-study` (PR #67): verifica sesión Auth, pero acepta `body.profile` sin consultar la membresía.

Estas piezas aún no forman un mecanismo común conectado.

## Regla de autorización objetivo

La identidad se obtiene exclusivamente de `auth.uid()` / usuario devuelto por `sb.auth.getUser()`. El cliente puede enviar un perfil solicitado, pero el servidor debe comprobar que existe exactamente una membresía activa para ese UUID y que su `member_label` coincide con el perfil solicitado. Si no existe, está desactivada, hay más de una coincidencia o el nombre no coincide, se rechaza la petición (403). No se debe inferir la identidad a partir de `localStorage`, nombre visible, correo no verificado o un campo JSON.

La membresía determina también el rol. Javier recibe contexto docente/administrador; Gema y Sofía reciben contexto de alumnas. El selector solo puede elegir entre perfiles autorizados por la sesión.

## Cambios técnicos que se deberían preparar en una rama posterior

1. **Orden de integración:** incorporar primero el esquema de membresías de biblioteca aprobado (PR #57/#60) en una rama de integración; no depender de una tabla que no exista en la base de la rama. A fecha de esta auditoría, PR #60 y PR #67 son ramas paralelas divergentes (comparación GitHub: PR #67 está 55 commits por delante y 74 por detrás de la rama de PR #60, con `main` como merge-base). No retargetear ni fusionar directamente sin reconciliar y volver a probar ambos conjuntos de cambios.
2. **RLS de `excelencia_profiles`:** ajustar SELECT, INSERT y UPDATE para exigir simultáneamente `user_id = auth.uid()` y una fila activa en `excelencia_library_members` cuyo `user_id = auth.uid()` y `member_label = excelencia_profiles.profile_name`. Mantener la comprobación en `USING` y `WITH CHECK`. No conceder DELETE si no es necesario.
3. **Edge Function `ai-study`:** después de `sb.auth.getUser()`, consultar la membresía activa con el mismo cliente ligado al token de la sesión. Comparar el perfil solicitado con `member_label`. Usar el `role` devuelto por la membresía para determinar el contexto; no derivar privilegios del string del cliente. Aplicar esta regla a `analyze`, `search` y `forecast`, no solo a previsiones.
4. **Cliente:** al iniciar sesión, cargar perfiles permitidos desde la membresía. No presentar el selector como autenticación. Si una cuenta solo tiene una membresía, no mostrar opciones de otras personas.
5. **Administración:** ninguna cuenta obtiene rol admin por seleccionar Javier. Solo la fila de membresía verificada con `role='admin'` concede operaciones administrativas.
6. **Pruebas negativas:** probar dos UUID Auth sintéticos con membresías distintas. A debe leer/insertar/actualizar solo su perfil; B solo el suyo. A debe recibir 403 al enviar el nombre de B a cada acción IA. Un miembro desactivado, no miembro, sesión ausente y perfil inexistente deben fallar. Intentar INSERT/UPDATE de un `profile_name` ajeno debe ser bloqueado por RLS.
7. **Verificación del despliegue:** antes de darlo por seguro, consultar las políticas y grants efectivos en el proyecto de staging, y ejecutar las pruebas con dos cuentas de prueba desechables. No usar las cuentas familiares reales.

## Coste y servicios externos

Los tests de esta rama son locales a Deno y no invocan Gemini ni descargan fuentes reales. La ejecución funcional de `forecast` sí invocaría Gemini usando la clave configurada. No se ha verificado que el proyecto Gemini tenga facturación desactivada ni coste garantizado de 0 €. No desplegar ni habilitar llamadas reales hasta comprobar que se mantiene el coste cero, sin tarjeta, contratación ni consumo de cuota de pago. Si no puede demostrarse, mantener la función deshabilitada.

## Condiciones de seguridad

- No aprovisionar UUIDs familiares ni cambiar roles sin confirmación y verificación de identidad.
- No ejecutar migraciones en staging/producción desde este documento.
- No usar service-role en navegador ni enviar claves privadas a Gemini.
- Mantener producción y los horarios/datos actuales sin cambios.
- No afirmar que los tests unitarios sustituyen una prueba real de RLS.

## Criterio de aceptación

La vinculación solo se considera implementada cuando las reglas de RLS y la Edge Function derivan el mismo perfil/rol desde el UUID Auth verificado, y las pruebas negativas de dos cuentas demuestran aislamiento. Hasta entonces, el selector de perfil es contexto de interfaz, no identidad ni autorización.
