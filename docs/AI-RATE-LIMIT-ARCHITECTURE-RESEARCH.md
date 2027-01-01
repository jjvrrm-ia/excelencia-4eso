# Investigación: límites de uso del servicio de IA

Fecha: 2027-01-01  
Estado: análisis técnico; no implementación ni despliegue.

## Objetivo

Proteger el coste y la disponibilidad de `ai-study` sin modificar el proyecto Supabase existente, sus tablas, políticas RLS, secretos ni datos reales.

## Hechos comprobados en el código actual

- La aplicación invoca directamente `supabaseClient.functions.invoke('ai-study', ...)`.
- La función `supabase/functions/ai-study/index.ts` valida el JWT con `auth.getUser()`.
- El cuerpo JSON admite hasta 18.000.000 bytes.
- El flujo de análisis admite hasta 10 imágenes; cada imagen puede tener hasta 1.600.000 caracteres base64 y el total de imágenes hasta 15.000.000 caracteres.
- El código hace reintentos y puede probar modelos alternativos de Gemini.
- No hay cuota persistente ni límite de frecuencia por usuario.
- La función actual no se ha probado aquí contra Gemini/Supabase reales.

## Alternativa estudiada: proxy Vercel + @vercel/firewall

La documentación oficial de Vercel permite usar `checkRateLimit()` con una clave calculada por el servidor, por ejemplo el ID autenticado de Supabase. El bucket se crea por clave y puede combinar usuario y otra dimensión. La regla correspondiente debe configurarse en el Firewall del proyecto.

Referencias:
- https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk
- https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting
- https://vercel.com/docs/functions/limitations

### Flujo que se necesitaría

1. El navegador enviaría las peticiones de IA a una ruta Vercel.
2. La ruta validaría el bearer token consultando Supabase Auth con `auth.getUser()`; nunca confiaría en un perfil o user ID enviado por el navegador como identidad.
3. Aplicaría el límite usando el ID devuelto por Supabase Auth.
4. Si el límite se supera, respondería 429 sin llamar a Gemini.
5. Si se permite, reenviaría el bearer token y el cuerpo al Edge Function actual.
6. La Edge Function actual seguiría haciendo sus propias validaciones y llamando a Gemini.

### Bloqueo técnico encontrado

**No se debe implementar este proxy para el flujo actual de análisis con fotografías.** Vercel Functions limita el cuerpo de petición/respuesta a 4,5 MB, mientras que la función Supabase actual admite hasta 18 MB y el flujo de imágenes puede superar 4,5 MB. El proxy rompería análisis legítimos con fotos grandes aunque el resto del código fuera correcto.

El proxy podría limitar consultas de texto pequeñas, pero dividir el tráfico entre dos rutas crearía políticas distintas y complejidad adicional. No se recomienda como solución general mientras el análisis con fotos siga pasando por el mismo endpoint.

### Límites del propio SDK

- Los contadores de Vercel Firewall son por región; una misma clave puede exceder el límite agregado si llega a varias regiones.
- El SDK requiere una regla Firewall con el mismo ID y configuración del proyecto; el proyecto Vercel candidato actualmente no tiene reglas personalizadas.
- La documentación describe una comprobación programática en rutas que atraviesan Vercel, no una forma de limitar directamente llamadas que van del navegador a Supabase.
- El control de frecuencia no equivale a un presupuesto mensual exacto de gasto.

## Opciones restantes

### A. Cuota persistente en Supabase

Crear un mecanismo atómico de cuota por usuario (por ejemplo RPC transaccional y almacenamiento persistente) y comprobarlo antes de invocar Gemini.

Ventaja: protege el endpoint actual, incluidas las imágenes, sin introducir el límite de 4,5 MB de Vercel.

Coste/riesgo: requiere cambios de esquema, funciones SQL, permisos/RLS y pruebas sobre el proyecto Supabase real. **No autorizado y no se debe ejecutar sin aprobación específica.**

### B. Almacén externo de cuotas

Usar un almacén persistente compartido y consultar desde el Edge Function antes de Gemini.

Ventaja: puede mantener intactas las tablas de perfiles y no requiere que el cuerpo pase por Vercel.

Coste/riesgo: nuevo proveedor, credenciales de servidor, dependencia, coste y política de fallo. Necesita revisar compatibilidad con Deno/Supabase Edge Functions, límites gratuitos y recuperación ante indisponibilidad. No configurar ni contratar nada sin aprobación.

### C. Protección temporal solo por IP

Podría reducir abuso casual, pero no protege bien contra múltiples usuarios detrás de una misma red, ni impone una cuota real por cuenta. Tampoco resuelve gasto mensual. No es sustituto de A o B.

## Recomendación

No implementar el proxy Vercel para el análisis actual: el límite de 4,5 MB lo hace incompatible con el flujo de fotografías. Mantener el endpoint actual sin cambios hasta elegir explícitamente entre cuota persistente en Supabase (A) o almacén externo (B).

Antes de elegir B, investigar compatibilidad y coste sin conectar servicios. Antes de ejecutar A o B, solicitar autorización concreta, porque ambas opciones introducen estado y configuración sensibles.

## Salvaguardas

- No se ha modificado Supabase, el endpoint, secretos, datos de perfiles ni producción.
- No se ha desplegado ni fusionado ninguna PR.
- Las pruebas simuladas existentes no demuestran cuotas reales ni calidad de Gemini.


## Nueva alternativa comprobada: Upstash Redis desde Supabase Edge Function

La documentación oficial de Supabase incluye un ejemplo específico de limitación de frecuencia con Upstash Redis desde Edge Functions, usando HTTP/REST y una clave basada en el ID del usuario autenticado:
- https://supabase.com/docs/guides/functions/examples/rate-limiting
- https://github.com/supabase/supabase/tree/master/examples/edge-functions/supabase/functions/upstash-redis-ratelimit

El paquete `@upstash/ratelimit` admite Deno y está diseñado para entornos serverless mediante HTTP. La comprobación se realizaría dentro de `ai-study`, después de validar la sesión con `auth.getUser()` y antes de llamar a Gemini. Por tanto, el cuerpo de fotos no atravesaría Vercel y se conservarían los límites de tamaño actuales.

### Ventajas

- Compatible con el endpoint actual y las peticiones con fotografías.
- Bucket por ID de usuario obtenido del JWT validado en el servidor; nunca por el perfil declarado por el navegador.
- No exige crear tablas ni modificar RLS en Supabase.
- El contador es externo y compartido, no depende de memoria local de una instancia.

### Costes y riesgos pendientes

- Requiere crear una cuenta/instancia Redis y guardar URL/token como secretos del proyecto Supabase.
- Introduce un proveedor externo, dependencia operativa y posible coste por comandos/uso. No se ha verificado qué plan gratuito o coste aplica a este caso; no asumir que es gratuito.
- Hay que definir el comportamiento seguro si Redis no responde: para operaciones que consumen Gemini, la recomendación es fallar cerrado con 503, nunca continuar sin limitador.
- Debe diseñarse una política separada para búsqueda y análisis, con ventanas y cuotas distintas; los límites concretos no se fijan sin conocer el uso legítimo y el plan/coste.
- La protección por frecuencia no establece por sí sola un presupuesto mensual de gasto ni limita el coste máximo de una única petición permitida.

### Evaluación actualizada

**Upstash Redis es ahora la opción técnica mejor encajada para un límite por usuario sin tocar el esquema de Supabase**, porque existe un ejemplo oficial de Supabase para este patrón y no introduce el límite de payload de Vercel Functions.

Sigue siendo una propuesta, no una implementación. No crear base Redis, cuenta, secretos, configuración ni despliegue sin autorización explícita.
