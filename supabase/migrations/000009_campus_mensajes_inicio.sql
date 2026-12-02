-- ─────────────────────────────────────────────────────────────────────────────
-- 000009 — Mensajes del inicio del campus, editables desde el admin.
--
-- Antes el subtítulo ("¿Con qué llegás hoy?") y las frases del día estaban
-- fijos en el código. Ahora hay una fila por grupo (alumnos, coaches,
-- administradores) con:
--   - subtitle:    la línea debajo del saludo. Vacía = no se muestra.
--   - show_quote:  si se muestra la frase del día.
--   - quotes:      las frases; el campus muestra una por día, rotando.
--
-- Lectura: cualquier persona con sesión (el campus la necesita).
-- Escritura: solo staff (admin → Inicio del campus).
--
-- Idempotente: seguro de correr más de una vez. No pisa lo ya editado.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.campus_home_messages (
    audience    TEXT PRIMARY KEY
                CHECK (audience IN ('alumnos', 'coaches', 'administradores')),
    subtitle    TEXT NOT NULL DEFAULT '',
    show_quote  BOOLEAN NOT NULL DEFAULT TRUE,
    quotes      TEXT[] NOT NULL DEFAULT '{}',
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  UUID
);

ALTER TABLE public.campus_home_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_all_access ON public.campus_home_messages;
CREATE POLICY staff_all_access ON public.campus_home_messages
    FOR ALL TO authenticated
    USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS campus_home_messages_read ON public.campus_home_messages;
CREATE POLICY campus_home_messages_read ON public.campus_home_messages
    FOR SELECT TO authenticated
    USING (TRUE);

-- Los mismos textos que había en el código, para que nada cambie hasta que
-- el equipo los edite.
INSERT INTO public.campus_home_messages (audience, subtitle, show_quote, quotes)
SELECT a.audience, '¿Con qué llegás hoy?', TRUE, ARRAY[
    'Cambiar la mirada es el primer paso para cambiar el resultado.',
    'Cada conversación es una oportunidad de crear algo nuevo.',
    'Escuchar de verdad es dejar de preparar la respuesta.',
    'Un quiebre no es un final: es una invitación a aprender.',
    'Lo que decís también construye lo que vivís.',
    'Aprender empieza cuando te animás a decir “no sé”.',
    'Tus juicios dicen tanto de vos como de lo que juzgás.',
    'Pedir ayuda también es un acto de liderazgo.',
    'Un compromiso cumplido vale más que cien promesas.',
    'Hoy podés elegir desde dónde mirar lo que te pasa.',
    'Las emociones no se esconden: se escuchan.',
    'Nadie aprende por vos, pero nadie aprende solo.',
    'Cada día es una oportunidad de ser el observador que querés ser.',
    'Para ver algo distinto, a veces hay que hacer preguntas distintas.'
]
FROM (VALUES ('alumnos'), ('coaches'), ('administradores')) AS a(audience)
ON CONFLICT (audience) DO NOTHING;

-- Que PostgREST relea el esquema ya mismo.
NOTIFY pgrst, 'reload schema';
