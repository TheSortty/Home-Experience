'use client';

// Admin → Inicio del campus: el subtítulo debajo del saludo ("Buen día,
// Ana.") y las frases del día, por separado para alumnos, coaches y
// administradores. Tabla `campus_home_messages` (migración 000009).
import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { restSelect, restUpsert } from '@home/services/supabaseRest';
import { getMyActorInfo } from '@home/services/activityEvents';
import {
  CAMPUS_AUDIENCES, defaultCampusHomeMessages, type CampusAudience, type CampusHomeMessages,
} from '@home/services/campusHome';

const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#00A9CE]/30';
const labelCls = 'block text-xs font-bold text-slate-600 mb-1';

interface Draft {
  subtitle: string;
  show_quote: boolean;
  /** Una frase por línea. */
  quotesText: string;
}

const toDraft = (m: CampusHomeMessages): Draft => ({
  subtitle: m.subtitle ?? '',
  show_quote: m.show_quote,
  quotesText: (m.quotes ?? []).join('\n'),
});

const linesOf = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);

export default function InicioCampusClient() {
  const [drafts, setDrafts] = useState<Record<CampusAudience, Draft> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState<CampusAudience | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await restSelect<CampusHomeMessages>('campus_home_messages', {
          columns: 'audience,subtitle,show_quote,quotes',
        });
        const next = {} as Record<CampusAudience, Draft>;
        for (const a of CAMPUS_AUDIENCES) {
          const row = data.find((r) => r.audience === a.key);
          next[a.key] = toDraft(row ?? defaultCampusHomeMessages(a.key));
        }
        setDrafts(next);
      } catch (err) {
        console.error('[campus] no se pudieron leer los mensajes del inicio', err);
        setLoadError(true);
      }
    })();
  }, []);

  const update = (a: CampusAudience, patch: Partial<Draft>) =>
    setDrafts((d) => (d ? { ...d, [a]: { ...d[a], ...patch } } : d));

  const save = async (a: CampusAudience) => {
    if (!drafts) return;
    const d = drafts[a];
    setSaving(a);
    try {
      const actor = await getMyActorInfo();
      await restUpsert(
        'campus_home_messages',
        {
          audience: a,
          subtitle: d.subtitle.trim(),
          show_quote: d.show_quote,
          quotes: linesOf(d.quotesText),
          updated_at: new Date().toISOString(),
          updated_by: actor?.profileId ?? null,
        },
        { onConflict: 'audience', returning: 'minimal' },
      );
      toast.success('Guardado. Ya se ve en el campus.');
    } catch (err) {
      console.error('[campus] no se pudo guardar', err);
      toast.error('No se pudo guardar. Probá de nuevo.');
    } finally {
      setSaving(null);
    }
  };

  if (loadError) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
        No se pudieron cargar los mensajes del inicio. Si es la primera vez, falta correr la
        actualización de la base de datos (migración 000009).
      </p>
    );
  }
  if (!drafts) return <p className="text-sm text-slate-500">Cargando…</p>;

  return (
    <div className="space-y-6 max-w-3xl">
      <p className="text-sm text-slate-600">
        Esto es lo que aparece debajo del saludo cuando alguien entra al campus. Cada grupo tiene
        sus propios textos. Las frases rotan: se muestra una distinta por día.
      </p>

      {CAMPUS_AUDIENCES.map((a) => {
        const d = drafts[a.key];
        const count = linesOf(d.quotesText).length;
        return (
          <section key={a.key} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">{a.label}</h3>
              <p className="mt-1 text-xs text-slate-400">{a.help}</p>
            </div>

            <label className="block">
              <span className={labelCls}>Línea debajo del saludo</span>
              <input
                value={d.subtitle}
                onChange={(e) => update(a.key, { subtitle: e.target.value })}
                placeholder="Dejalo vacío para no mostrar nada"
                className={inputCls}
              />
            </label>

            <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <input
                type="checkbox"
                checked={d.show_quote}
                onChange={(e) => update(a.key, { show_quote: e.target.checked })}
                className="h-4 w-4 accent-[#00A9CE]"
              />
              Mostrar la frase del día
            </label>

            <label className="block">
              <span className={labelCls}>Frases ({count}) · una por renglón</span>
              <textarea
                value={d.quotesText}
                onChange={(e) => update(a.key, { quotesText: e.target.value })}
                rows={8}
                disabled={!d.show_quote}
                className={`${inputCls} font-mono leading-relaxed disabled:bg-slate-50 disabled:text-slate-400`}
              />
            </label>

            <div className="flex justify-end">
              <button
                onClick={() => save(a.key)}
                disabled={saving !== null}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-700 text-white text-sm font-bold rounded-xl disabled:opacity-50 transition-colors"
              >
                {saving === a.key ? 'Guardando…' : `Guardar ${a.label.toLowerCase()}`}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
