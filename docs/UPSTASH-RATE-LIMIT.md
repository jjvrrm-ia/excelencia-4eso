# Control de uso de IA con Upstash Redis

## Estado

Implementación experimental en la PR #40. No está fusionada ni desplegada. No hay instancia Redis vinculada y no existen secretos Redis configurados en Supabase.

## Flujo

1. La Edge Function `ai-study` valida el bearer token mediante `supabase.auth.getUser()`.
2. Valida la acción, el perfil declarado y los datos necesarios para `search` o `analyze`.
3. Calcula SHA-256 del UUID autenticado. Redis recibe ese identificador derivado, no el UUID original.
4. Consulta un limitador `slidingWindow` con prefijo distinto por operación:
   - `excelencia:ai:search:v1`
   - `excelencia:ai:analyze:v1`
5. Si se alcanza el límite, devuelve HTTP 429 y `Retry-After`.
6. Si Redis no está configurado, falla, responde de forma inválida o supera cuatro segundos, devuelve HTTP 503. No se llama a Gemini.
7. Solo tras superar el control se continúa hacia Gemini.

No se envían a Redis el texto de los apuntes, las fotografías, el nombre del perfil ni la asignatura. Redis almacena los contadores necesarios para el algoritmo. El identificador SHA-256 es pseudónimo, no debe describirse como anónimo.

## Variables de entorno del servidor

Configurar exclusivamente como secretos/variables de la Edge Function en Supabase:

- `UPSTASH_REDIS_REST_URL`: endpoint REST HTTPS de la base Redis.
- `UPSTASH_REDIS_REST_TOKEN`: token REST privado.
- `AI_RATE_LIMIT_SEARCH_MAX`: número máximo de búsquedas por usuario en la ventana.
- `AI_RATE_LIMIT_ANALYZE_MAX`: número máximo de análisis por usuario en la ventana.
- `AI_RATE_LIMIT_WINDOW_SECONDS`: ventana común, entre 10 y 86400 segundos.

No hay valores predeterminados intencionados para los límites: si faltan, el sistema falla cerrado. Los umbrales deben decidirse tras revisar el uso real y el coste aceptable; no se deben improvisar ni fijar desde el navegador.

## Privacidad y seguridad

- Nunca incluir el token Redis en HTML, JavaScript del navegador, GitHub, documentación pública o logs.
- No registrar URL/token Redis ni el identificador derivado completo.
- El SDK de rate limit se configura con telemetría desactivada.
- La identidad procede de Supabase Auth; el cliente no puede escoger el identificador de cuota.
- Los límites de búsqueda y análisis son independientes.
- La operación se bloquea si Redis no está disponible (fail closed).
- El timeout evita esperar indefinidamente. Una petición Redis que se resuelva después del timeout podría haber contado igualmente; el cliente recibe 503 y Gemini no se invoca.
- El límite por ventana no equivale a un presupuesto mensual. Una petición permitida todavía puede usar muchos tokens o imágenes; deben mantenerse los límites de tamaño y añadirse una política presupuestaria antes de producción.
- Este limitador no cambia la autorización de acceso a perfiles ni sustituye las políticas RLS de Supabase.

## Pruebas

Workflow `.github/workflows/validate-ai-rate-limit.yml`:

- Pruebas aisladas con dobles de Redis y Ratelimit.
- Identidad derivada, separación de acciones, configuración inválida, ventana inválida, límite alcanzado, caída de Redis y timeout.
- Comprobación de tipos Deno del limitador y de la Edge Function completa.

Estas pruebas no son una prueba de integración real con Upstash, Supabase Auth ni Gemini.

## Activación futura (solo administrador)

1. Revisar condiciones, ubicación/región, límites de servicio, coste y política de tratamiento de datos del proveedor.
2. Crear o seleccionar una base Redis administrada por el titular adulto/administrador.
3. Guardar URL y token como secretos de la función Supabase correspondiente.
4. Acordar límites iniciales y ventana según uso legítimo y presupuesto; introducirlos como variables de servidor.
5. Desplegar primero en un entorno de pruebas separado, nunca directamente sobre producción.
6. Verificar con una cuenta de prueba que:
   - solicitudes válidas permitidas llegan a Gemini;
   - al superar el límite se obtiene 429 y no se llama a Gemini;
   - Redis apagado, token incorrecto y timeout producen 503 y no llaman a Gemini;
   - dos usuarios tienen contadores independientes;
   - search y analyze tienen contadores independientes.
7. Revisar consumo, logs y recuperación antes de considerar promoción.

## Rollback

La reversión del código consiste en retirar esta integración de la Edge Function y volver al código anterior de forma controlada. Antes de hacerlo en producción, revisar que la versión anterior no elimine ni altere otros controles de seguridad. La instancia Redis y sus secretos no deben borrarse automáticamente durante un rollback: primero se verifica si otra función los utiliza.
