# Upstash Redis — función de vista previa

## Alcance y seguridad
Esta carpeta prepara una versión de prueba de `ai-study-preview`. No modifica la función activa ni el código de producción `ai-study`, y este PR no despliega nada.

La función mantiene autenticación JWT y validación de usuario con `supabase.auth.getUser()`. Redis recibe únicamente un identificador pseudónimo SHA-256 derivado del UUID autenticado, junto con el contador/operación; no recibe apuntes, imágenes, nombres de perfil ni asignaturas.

## Cobertura de cuota
- `search` utiliza `AI_RATE_LIMIT_SEARCH_MAX`.
- `analyze` y `forecast` comparten `AI_RATE_LIMIT_ANALYZE_MAX`. Esto evita que la acción `forecast`, que también invoca Gemini, quede fuera del control.
- Ventana común: `AI_RATE_LIMIT_WINDOW_SECONDS`.
- El control de cuota se ejecuta tras autenticar y validar la acción/perfil, antes de recuperar fuentes externas o invocar Gemini. Las peticiones con acción y perfil válidos consumen cuota aunque después falte algún campo de contenido.\n- Redis no disponible, configuración inválida o timeout: HTTP 503 y Gemini no se invoca.
- Cuota agotada: HTTP 429 con `Retry-After`.

## Secretos requeridos en Supabase (solo servidor)
`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AI_RATE_LIMIT_SEARCH_MAX`, `AI_RATE_LIMIT_ANALYZE_MAX`, `AI_RATE_LIMIT_WINDOW_SECONDS`.

No se almacenan valores de secretos en Git. No pegues tokens ni claves en incidencias, commits o chats.

## Verificación
El workflow ejecuta las pruebas aisladas existentes y comprueba tipos del helper Redis. La función preview heredada contiene diagnósticos TypeScript previos (parámetros implícitos y errores `unknown`); por eso no se presenta su archivo completo como typechecked. Antes de desplegar conviene completar esa limpieza de tipos o una compilación aislada equivalente. Las pruebas usan dobles; no demuestran conectividad real con Redis ni llamadas reales a Gemini.

## Activación pendiente
Antes de desplegar, un administrador adulto debe revisar y autorizar explícitamente el despliegue exclusivo de `ai-study-preview`. Después se deben hacer pruebas controladas con una cuenta de prueba:
1. Una búsqueda permitida y otra hasta alcanzar el límite.
2. Un análisis permitido y otro hasta alcanzar el límite.
3. Una previsión consume la misma cuota que análisis.
4. Sin Redis disponible, respuesta 503 y ninguna llamada a Gemini.
5. Comprobar `Retry-After`, recuperación tras la ventana y que no se altera ningún perfil/horario.
6. Revisar logs sin registrar tokens, imágenes, apuntes ni UUID.

Rollback: restaurar la versión anterior de `ai-study-preview` (versión 8) mediante el procedimiento de despliegue administrado. No tocar `ai-study`.
