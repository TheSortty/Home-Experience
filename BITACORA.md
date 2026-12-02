# Bitácora — HOME Experience (siendohome.com / campus.siendohome.com)

Notas de trabajo para retomar sin contexto. Las reglas del repo están en
`CLAUDE.md` y `CONSTRAINTS.md`; esto es el estado y el historial.

## Estado actual

- **Frases del inicio del campus editables** (2026-12-02): migración 000009
  **ya corrida en producción** (3 filas, 14 frases cada una, RLS ok). El
  código está listo en local, con typecheck y build OK, pero **sin commitear
  ni pushear**: falta el OK de Gon para el push (push = producción). Hasta
  entonces el campus sigue con los textos fijos de antes, que son los mismos.

## Pendientes

- Commit + push de lo de las frases, cuando Gon lo pida.
- Cambiar los textos de coaches y administradores: hoy arrancan con las
  mismas 14 frases que alumnos.
- Rotar la llave de Supabase (quedó en el historial de la terminal/celular):
  generar una nueva en la cuenta dueña de Home, reemplazarla en
  `~/.config/siendohome/supabase.env` y en el MCP `supabase-home`, y borrar
  la vieja.

## Acceso a Supabase desde littlemc

- Proyecto: `qvdjpmcprbinvrcczyhp` (otra cuenta, no la del conector de claude.ai).
- Llave (PAT `sbp_`): `~/.config/siendohome/supabase.env` (permisos 600).
  Nunca va al repo, que es público.
- MCP `supabase-home`: solo lectura, registrado a nivel usuario.
- Para escribir (migraciones): API de gestión,
  `POST https://api.supabase.com/v1/projects/qvdjpmcprbinvrcczyhp/database/query`
  con `{"query": "...", "read_only": false}`. No hay `jq` en littlemc: armar
  el JSON con Node.

## Cómo rehacer cada cosa

### Frases del inicio del campus

Qué se ve: en `campus.siendohome.com/dashboard`, debajo de "Buen día, Ana."
va una línea ("¿Con qué llegás hoy?") y la frase del día.

- **Tabla:** `campus_home_messages`, una fila por grupo (`alumnos`, `coaches`,
  `administradores`) con `subtitle` (vacío = no se muestra), `show_quote` y
  `quotes text[]`. Lee cualquiera con sesión; escribe solo staff.
- **Grupo:** sale del rol de campus (`audienceForRole` en
  `packages/services/src/campusHome.ts`). Un admin que cursa un programa
  cuenta como alumno en el campus, así que ve lo de Alumnos.
- **Frase del día:** `pickDailyQuote`, rota por día del año en hora argentina.
- **Campus:** `apps/campus/src/app/(campus)/dashboard/page.tsx` lee la fila
  con try/catch; si falla, usa `defaultCampusHomeMessages` (los textos que
  estaban fijos en el código).
- **Admin:** `/admin/campus` ("Inicio del campus" en el menú, para admins):
  `apps/marketing/src/app/admin/(shell)/campus/InicioCampusClient.tsx`. Un
  textarea por grupo, una frase por renglón, guarda con `restUpsert`.
- **Tipos:** la tabla se agregó a mano en
  `packages/db-types/src/database.types.ts`.
- **Para volver atrás:** revertir el commit; la tabla puede quedar (no la usa
  nada más) o borrarse con `DROP TABLE public.campus_home_messages;`.

## Verificación en esta máquina (Linux)

- `gitleaks` no está instalado acá, así que `check:fast`/`check:task` cortan en
  el primer paso. Correr por separado: `npm run check:arch` y `npm run typecheck`.
- No hay `.env.local`: `npm run build` falla en `/api/admin/create-student`.
  Para comprobar que compila: `NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder npm run build`.
- Después de `npm install` o `build`, volver atrás `package-lock.json` y
  `apps/*/next-env.d.ts` si cambiaron solos.

## Historial

- **2026-12-02** — Frases del inicio del campus: dejan de estar fijas en el
  código. Nueva tabla `campus_home_messages` (migración 000009), pantalla
  admin "Inicio del campus" y lectura por grupo en el dashboard del campus.
  Nota en `/admin/novedades` (v1.13). Typecheck y build de las dos apps OK.
  Llave de Supabase de Home cargada en littlemc, MCP `supabase-home` (solo
  lectura) registrado y migración 000009 corrida y verificada. Push pendiente.
