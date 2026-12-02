// Mensajes del inicio del campus: el subtítulo debajo del saludo y la frase
// del día. Se editan desde admin → Inicio del campus y viven en la tabla
// `campus_home_messages` (una fila por grupo). Ver migración 000009.
import { isAdminRole } from './roleService';

export type CampusAudience = 'alumnos' | 'coaches' | 'administradores';

export const CAMPUS_AUDIENCES: { key: CampusAudience; label: string; help: string }[] = [
  { key: 'alumnos', label: 'Alumnos', help: 'Lo que ve cada alumno al entrar al campus.' },
  { key: 'coaches', label: 'Coaches', help: 'Lo que ven los coaches al entrar al campus.' },
  {
    key: 'administradores',
    label: 'Administradores',
    help: 'Lo que ve el equipo al entrar al campus. Si alguien del equipo cursa un programa, ve lo de Alumnos.',
  },
];

export interface CampusHomeMessages {
  audience: CampusAudience;
  /** Línea debajo del saludo. Vacía = no se muestra. */
  subtitle: string;
  show_quote: boolean;
  quotes: string[];
}

// Lo que había fijo en el código. Se usa si la tabla todavía no existe o la
// consulta falla, para que el inicio nunca quede roto.
const DEFAULT_QUOTES = [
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
  'Para ver algo distinto, a veces hay que hacer preguntas distintas.',
];

export function defaultCampusHomeMessages(audience: CampusAudience): CampusHomeMessages {
  return { audience, subtitle: '¿Con qué llegás hoy?', show_quote: true, quotes: [...DEFAULT_QUOTES] };
}

/** Grupo según el rol de campus (no el rol real: ver resolveCampusRole). */
export function audienceForRole(role: string | null | undefined): CampusAudience {
  if (isAdminRole(role ?? '')) return 'administradores';
  if (role === 'coach') return 'coaches';
  return 'alumnos';
}

function dayOfYearAR(): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const y = n('year');
  return Math.floor((Date.UTC(y, n('month') - 1, n('day')) - Date.UTC(y, 0, 0)) / 86400000);
}

/** Frase del día (hora argentina), o null si no hay que mostrar ninguna. */
export function pickDailyQuote(m: Pick<CampusHomeMessages, 'show_quote' | 'quotes'>): string | null {
  if (!m.show_quote) return null;
  const quotes = m.quotes.map((q) => q.trim()).filter(Boolean);
  if (quotes.length === 0) return null;
  return quotes[dayOfYearAR() % quotes.length];
}
