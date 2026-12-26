# EXCELENCIA · 4.º ESO — versión 3.0

Recupera el diseño de azul marino, dorado y marfil, con emblema «10», manteniendo perfiles, horario, asignaturas, radar de exámenes, análisis de apuntes y archivo.

## Activar sincronización e IA

1. Crea un proyecto Supabase.
2. Ejecuta `supabase/schema.sql` en SQL Editor.
3. En Project Settings → API copia Project URL y clave pública anon/publishable.
4. En Authentication → URL Configuration añade como Site URL y Redirect URL `https://jjvrrm-ia.github.io/excelencia-4eso/Excelencia_4ESO.html`.
5. Instala Supabase CLI y ejecuta desde la raíz del repo:

```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase secrets set GEMINI_API_KEY=TU_CLAVE_GEMINI
supabase secrets set GEMINI_MODEL=gemini-2.5-flash
supabase functions deploy ai-study
```

6. En la aplicación, abre Nube e IA, pega Project URL y clave pública, guarda e inicia sesión mediante el enlace enviado al correo.
7. Sincroniza ahora. Cada perfil se guarda como fila separada y RLS impide acceder a los datos de otras cuentas.

La función ai-study valida el JWT y llama a Gemini desde el servidor. Nunca publiques la clave Gemini en el HTML ni en GitHub. Las fotos se envían a Gemini; no subas datos personales innecesarios.

La sincronización y la IA no se activarán hasta configurar Supabase y desplegar la función. Los datos locales siguen guardándose en el navegador.
