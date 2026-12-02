import React from 'react';
import Link from 'next/link';
import {
  IoPlayCircleOutline, IoDocumentTextOutline, IoCheckmarkCircleOutline, IoFlameOutline,
  IoTimeOutline, IoChevronForwardOutline, IoBookOutline, IoCalendarOutline,
  IoEyeOutline,
} from 'react-icons/io5';
import { createClient } from '@home/services/supabase/server';
import { resolveRole, isAdminRole } from '@home/services/roleService';
import { getStudentProgress, getLmsCourseProgress, type LmsCourseProgress } from '@home/services/progressService';
import { normalizeImageUrl } from '@home/services/imageUrl';
import { resolveCourseAccess, resolveCampusRole } from '@home/services/courseAccess';
import QuoteOfTheDay from '../_components/QuoteOfTheDay';
import {
  audienceForRole, defaultCampusHomeMessages, pickDailyQuote, type CampusHomeMessages,
} from '@home/services/campusHome';

const MONTHS_ES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

function parseDateLocal(dateStr: string) {
  if (!dateStr) return new Date();
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Saludo según la hora local en Argentina, no la hora del servidor.
function getGreeting(): string {
  const hour = parseInt(
    new Intl.DateTimeFormat('es-AR', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'America/Argentina/Buenos_Aires',
    }).format(new Date()),
    10,
  );
  // De madrugada (0 a 6 h) también es "Buenas noches".
  if (hour >= 6 && hour < 12) return 'Buen día';
  if (hour >= 12 && hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function getYoutubeThumbnail(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : null;
}

export default async function CampusDashboardPage() {
  const supabase = await createClient();

  // ── Option B: use getSession() instead of getUser() to avoid a redundant
  // network round-trip.  The layout + middleware already validated the JWT
  // for this request — reading the session from the cookie is safe here.
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  // resolveRole uses the Supabase client RPC; wrap so a single failure
  // doesn't abort the whole render (Option A).
  let role: string | null = null;
  try {
    role = user ? await resolveCampusRole(supabase, user.id, await resolveRole(supabase, user.id)) : null;
  } catch {
    role = null;
  }

  const isOrganizer = isAdminRole(role ?? '');

  // Subtítulo y frase del día según el grupo (alumnos / coaches /
  // administradores). Se editan en admin → Inicio del campus. Si la consulta
  // falla, quedan los textos de siempre.
  const audience = audienceForRole(role);
  let homeMessages: CampusHomeMessages = defaultCampusHomeMessages(audience);
  try {
    const { data } = await supabase
      .from('campus_home_messages')
      .select('audience, subtitle, show_quote, quotes')
      .eq('audience', audience)
      .maybeSingle();
    if (data) homeMessages = data as CampusHomeMessages;
  } catch { /* safe default: textos de siempre */ }
  const subtitle = homeMessages.subtitle?.trim() ?? '';
  const quote = pickDailyQuote(homeMessages);

  let firstName = 'Alumno';
  let enrollments: any[] = [];
  let completedCount = 0;
  let totalLessonsCount = 0;
  // `mediaLabel` es lo que la tarjeta muestra cuando la clase no tiene video:
  // el tipo de material adjunto ("PDF") o, si no hay adjuntos, "Lectura".
  let nextLesson: {
    lessonId: string; lessonTitle: string; courseId: string;
    moduleName: string; cycleName: string;
    videoUrl: string | null; mediaLabel: string;
  } | null = null;
  let upcomingSessions: any[] = [];

  if (user) {
    // ── Option A: each query block is wrapped with try/catch so a Supabase
    // I/O error (Cloudflare Error 1101) produces a safe fallback rather than
    // crashing the Worker response.

    // Profile ────────────────────────────────────────────────────────────────
    let profile: { first_name: string | null; id: string; role: string | null } | null = null;
    try {
      const { data } = await supabase
        .from('profiles')
        .select('first_name, id, role')
        .eq('user_id', user.id)
        .maybeSingle();
      profile = data;
    } catch { /* safe default: null */ }

    if (profile?.first_name) firstName = profile.first_name;

    const canSeeEverything = isOrganizer;

    // Courses ────────────────────────────────────────────────────────────────
    // Sólo los programas que la persona tiene asignados. Los demás existen y se
    // ven bloqueados, pero en la vidriera de /cursos, no en su tablero.
    let publishedCourses: any[] = [];
    try {
      const { data: allCourses } = await supabase
        .from('courses')
        .select('id, title, cover_image_url, is_published');
      const access = await resolveCourseAccess(supabase, profile?.id, role);
      publishedCourses = (allCourses || []).filter(
        (c: any) => c.is_published && (canSeeEverything || access.can(c.id))
      );
    } catch { /* safe default: [] */ }

    // Student progress ───────────────────────────────────────────────────────
    const studentProgressList = profile?.id && !canSeeEverything
      ? await getStudentProgress(supabase, profile.id).catch(() => [])
      : [];

    const progressByCourse = new Map(
      studentProgressList.filter(p => p.courseId).map(p => [p.courseId as string, p])
    );

    const cycleIds: string[] = studentProgressList.map(p => p.cycleId).filter(Boolean);

    for (const prog of studentProgressList) {
      completedCount += prog.completedLessons;
      totalLessonsCount += prog.totalLessons;

      if (!nextLesson && prog.nextLessonId) {
        nextLesson = {
          lessonId: prog.nextLessonId,
          lessonTitle: prog.nextLessonTitle || 'Continuar lección',
          courseId: prog.courseId || '',
          moduleName: prog.nextModuleTitle || 'Módulo',
          cycleName: prog.cycleName || 'Programa',
          videoUrl: null,
          mediaLabel: 'Lectura',
        };
      }
    }

    // get_student_progress sólo alcanza los cursos que cuelgan de un ciclo. Los
    // cursos asignados directo (course_access) se cuentan sobre el propio curso.
    const unlinkedCourseIds = publishedCourses
      .filter((c: any) => !progressByCourse.has(c.id))
      .map((c: any) => c.id);
    const lmsProgressByCourse = profile?.id && !canSeeEverything
      ? await getLmsCourseProgress(supabase, profile.id, unlinkedCourseIds)
          .catch(() => new Map<string, LmsCourseProgress>())
      : new Map<string, LmsCourseProgress>();

    for (const [courseId, lms] of lmsProgressByCourse) {
      completedCount += lms.completedLessons;
      totalLessonsCount += lms.totalLessons;

      if (!nextLesson && lms.nextLessonId) {
        const course = publishedCourses.find((c: any) => c.id === courseId);
        nextLesson = {
          lessonId: lms.nextLessonId,
          lessonTitle: lms.nextLessonTitle || 'Continuar lección',
          courseId,
          moduleName: lms.nextModuleTitle || 'Módulo',
          cycleName: course?.title || 'Curso del campus',
          videoUrl: null,
          mediaLabel: 'Lectura',
        };
      }
    }

    // Construir enrollments con los cursos que la persona tiene asignados
    enrollments = publishedCourses.map(c => {
      const prog = progressByCourse.get(c.id);
      const lms = lmsProgressByCourse.get(c.id);
      return {
        id: prog?.enrollmentId ?? `available-${c.id}`,
        status: prog?.enrollmentStatus ?? (canSeeEverything ? 'active' : 'available'),
        cycles: {
          id: prog?.cycleId ?? '',
          name: prog?.cycleName ?? (canSeeEverything ? 'Ciclo Preview' : 'Curso del campus'),
          course_id: c.id,
          courses: {
            id: c.id,
            title: c.title,
            cover_image_url: c.cover_image_url,
          },
        },
        progressPercent: prog?.progressPercent ?? lms?.progressPercent ?? 0,
      };
    });

    // Next lesson video URL ──────────────────────────────────────────────────
    // La tarjeta muestra el play sólo si hay video; si no, anuncia el material
    // adjunto (PDF o lo que sea) para no prometer un reproductor que no existe.
    if (nextLesson?.lessonId) {
      try {
        const { data: lessData } = await supabase
          .from('lessons')
          .select('video_url, lesson_resources(type)')
          .eq('id', nextLesson.lessonId)
          .single();
        if (lessData?.video_url) nextLesson.videoUrl = lessData.video_url;

        if (!nextLesson.videoUrl) {
          const types: string[] = ((lessData as any)?.lesson_resources ?? [])
            .map((r: any) => (r.type ?? '').toLowerCase())
            .filter(Boolean);
          if (types.length > 0) {
            nextLesson.mediaLabel = types.every((t) => t === 'pdf') ? 'PDF' : 'Material';
          }
        }
      } catch { /* safe default: sin video y sin material */ }
    }

    // Upcoming sessions ──────────────────────────────────────────────────────
    // Use Promise.allSettled so one failing query doesn't cancel the other
    // (and doesn't propagate an unhandled rejection into the Worker).
    const todayStr = new Date().toISOString().split('T')[0];
    const publishedCourseIds = publishedCourses.map((c: any) => c.id);

    const [courseSessResult, cycleSessResult] = await Promise.allSettled([
      publishedCourseIds.length > 0
        ? supabase
            .from('course_sessions')
            .select('id, session_date, session_time, label, course_id, courses(title)')
            .in('course_id', publishedCourseIds)
            .gte('session_date', todayStr)
            .order('session_date', { ascending: true })
            .limit(5)
        : Promise.resolve({ data: [] as any[] }),
      cycleIds.length > 0
        ? supabase
            .from('cycle_sessions')
            .select('id, session_date, label, cycle_id, cycles(name)')
            .in('cycle_id', cycleIds)
            .gte('session_date', todayStr)
            .order('session_date', { ascending: true })
            .limit(5)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const courseSessData =
      courseSessResult.status === 'fulfilled' ? (courseSessResult.value.data || []) : [];
    const cycleSessData =
      cycleSessResult.status === 'fulfilled' ? (cycleSessResult.value.data || []) : [];

    const combinedSessions = [
      ...(courseSessData as any[]).map((s: any) => ({
        id: `cs-${s.id}`,
        session_date: s.session_date,
        label: s.label,
        cycles: { name: s.courses?.title ?? 'Programa' },
      })),
      ...(cycleSessData as any[]),
    ];
    combinedSessions.sort((a, b) => a.session_date.localeCompare(b.session_date));
    upcomingSessions = combinedSessions.slice(0, 3);
  }

  const activeCoursesCount = enrollments.length;
  const overallProgress = totalLessonsCount > 0
    ? Math.round((completedCount / totalLessonsCount) * 100)
    : 0;

  const nextSessionDate = upcomingSessions[0]
    ? parseDateLocal(upcomingSessions[0].session_date)
    : null;
  const nextSessionLabel = nextSessionDate
    ? `${nextSessionDate.getDate()} ${MONTHS_ES[nextSessionDate.getMonth()]}`
    : 'Todavía nada';

  return (
    <div className="space-y-8 pb-12">

      {/* GREETING */}
      <section className="bg-cream rounded-2xl border border-cream-deep p-6 md:p-8">
        <h1 className="font-serif text-4xl md:text-5xl font-medium tracking-tight text-ink">{getGreeting()}, {firstName}.</h1>
        {subtitle && <p className="text-slate-600 mt-2 font-medium italic font-serif">{subtitle}</p>}
        {quote && <QuoteOfTheDay text={quote} />}
      </section>

      {/* STATS */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div data-anim="card" className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
            <IoBookOutline size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">{isOrganizer ? 'Programas activos' : 'Programas en curso'}</p>
            <p className="text-2xl font-bold text-slate-900">{activeCoursesCount}</p>
          </div>
        </div>

        {isOrganizer ? (
          <div data-anim="card" className="bg-amber-50 rounded-xl p-5 border border-amber-200 shadow-sm flex items-center gap-4 col-span-1 md:col-span-1">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
              <IoEyeOutline size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-amber-700">Modo</p>
              <p className="text-base font-bold text-amber-800">Organizador</p>
            </div>
          </div>
        ) : (
          <div data-anim="card" className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center">
              <IoCheckmarkCircleOutline size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Clases atravesadas</p>
              <p className="text-2xl font-bold text-slate-900">{completedCount}</p>
            </div>
          </div>
        )}

        {isOrganizer ? (
          <div data-anim="card" className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex items-center gap-4 col-span-1 md:col-span-1 opacity-40">
            <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-500 flex items-center justify-center">
              <IoFlameOutline size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Progreso</p>
              <p className="text-base font-bold text-slate-400">—</p>
            </div>
          </div>
        ) : (
          <div data-anim="card" className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-500 flex items-center justify-center">
              <IoFlameOutline size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Cuánto recorriste</p>
              <p className="text-2xl font-bold text-slate-900">{overallProgress}%</p>
            </div>
          </div>
        )}

        <div data-anim="card" className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-purple-50 text-purple-500 flex items-center justify-center">
            <IoTimeOutline size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Próximo encuentro</p>
            <p className="text-base font-bold text-slate-900 truncate">{nextSessionLabel}</p>
          </div>
        </div>
      </section>

      {/* CONTINUE LEARNING */}
      {nextLesson && (
        <section>
          <h2 className="font-serif text-2xl font-medium tracking-tight text-slate-900 mb-4">Por dónde vas</h2>
          <Link
            href={`/cursos/${nextLesson.courseId}/${nextLesson.lessonId}`}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col md:flex-row group hover:shadow-md transition-shadow"
          >
            <div className="w-full md:w-64 h-48 md:h-auto relative overflow-hidden flex-shrink-0">
              {getYoutubeThumbnail(nextLesson.videoUrl) ? (
                <>
                  <img
                    src={getYoutubeThumbnail(nextLesson.videoUrl)!}
                    alt={nextLesson.lessonTitle}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/30" />
                </>
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-indigo-500 to-[#00A9CE]" />
              )}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                {nextLesson.videoUrl ? (
                  <IoPlayCircleOutline size={64} className="text-white/90 group-hover:scale-110 transition-transform duration-300 drop-shadow-lg" />
                ) : (
                  <>
                    <IoDocumentTextOutline size={56} className="text-white/90 group-hover:scale-110 transition-transform duration-300 drop-shadow-lg" />
                    <span className="text-white/80 text-xs font-bold uppercase tracking-widest">
                      {nextLesson.mediaLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="p-6 flex-1 flex flex-col justify-center">
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-600 text-xs font-bold uppercase tracking-wide">
                  {nextLesson.cycleName}
                </span>
                <span className="text-xs text-slate-400 font-medium">{nextLesson.moduleName}</span>
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">{nextLesson.lessonTitle}</h3>
              <p className="text-slate-500 text-sm mb-6">Volvé a lo último que dejaste abierto.</p>
              <div className="mt-auto">
                <div className="flex justify-between text-xs font-medium text-slate-500 mb-2">
                  <span>Tu recorrido</span>
                  <span>{overallProgress}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#00A9CE] rounded-full transition-all" style={{ width: `${overallProgress}%` }} />
                </div>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* PROGRAMS + AGENDA GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* Programs — 2 cols */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-slate-900">
              {isOrganizer ? 'Programas del campus' : 'Tus programas'}
            </h2>
            <Link href="/cursos" className="text-sm font-medium text-[#00A9CE] hover:underline flex items-center gap-1">
              Ver todos <IoChevronForwardOutline />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {enrollments.length > 0 ? (
              enrollments.map((enr: any, idx: number) => {
                const courseId = enr.cycles?.course_id;
                const href = courseId ? `/cursos/${courseId}` : '/cursos';
                const coverSrc = normalizeImageUrl(enr.cycles?.courses?.cover_image_url, 'w800');
                return (
                  <Link
                    key={enr.id}
                    href={href}
                    data-anim="card"
                    className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col hover:border-[#00A9CE]/30 hover:shadow-md transition-all"
                  >
                    {/* El gradiente va SIEMPRE, no sólo cuando falta portada: si
                        la imagen existe pero no carga (borrada del bucket, link de
                        Drive caído), queda él de fondo en vez de una caja blanca.
                        alt="" a propósito — el título ya está en el <h3> de abajo,
                        así que la portada es decorativa y un alt con texto se
                        dibujaría encima del gradiente al fallar. */}
                    <div className={`h-32 relative overflow-hidden bg-gradient-to-r ${idx % 2 === 0 ? 'from-[#00A9CE] to-blue-600' : 'from-emerald-400 to-teal-500'}`}>
                      {coverSrc && (
                        <img
                          src={coverSrc}
                          alt=""
                          className="absolute inset-0 w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div className="absolute top-3 right-3 px-2 py-1 bg-white/20 backdrop-blur-md rounded-md text-white text-xs font-bold flex items-center gap-1">
                        {isOrganizer ? <><IoEyeOutline size={11} /> Organizando</> : 'Cursando'}
                      </div>
                    </div>
                    <div className="p-4 flex flex-col flex-1">
                      <h3 className="font-bold text-slate-900 mb-1">{enr.cycles?.courses?.title ?? enr.cycles?.name ?? 'Programa'}</h3>
                      {enr.cycles?.courses?.title && enr.cycles?.name && (
                        <p className="text-xs text-slate-500 mb-1">{enr.cycles.name}</p>
                      )}
                      <div className="mt-auto pt-4 border-t border-slate-100">
                        {isOrganizer ? (
                          <p className="text-xs text-amber-600 font-bold uppercase tracking-wide flex items-center gap-1">
                            <IoEyeOutline size={11} /> Vista completa
                          </p>
                        ) : (
                          <>
                            <div className="flex justify-between text-xs font-medium text-slate-500 mb-1">
                              <span>Tu recorrido</span>
                              <span className="text-[#00A9CE]">{enr.progressPercent ?? 0}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                              <div className="h-full bg-[#00A9CE] rounded-full transition-all" style={{ width: `${enr.progressPercent ?? 0}%` }} />
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="col-span-2 bg-cream border-2 border-dashed border-cream-deep rounded-xl p-8 text-center text-slate-600 font-serif italic">
                Cuando arranques tu próximo programa, lo vas a ver acá.
              </div>
            )}
          </div>
        </div>

        {/* Agenda — 1 col */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-slate-900">Próximos encuentros</h2>
          </div>

          {upcomingSessions.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
              {upcomingSessions.map((s: any) => {
                const d = parseDateLocal(s.session_date);
                const isToday = d.toDateString() === new Date().toDateString();
                return (
                  <div key={s.id} data-anim="card" className="p-4 flex items-center gap-3">
                    <div className={`flex flex-col items-center justify-center w-11 h-11 rounded-lg flex-shrink-0 border ${
                      isToday ? 'bg-[#00A9CE] border-[#00A9CE] text-white' : 'bg-slate-50 border-slate-200'
                    }`}>
                      <span className={`text-[10px] font-bold uppercase ${isToday ? 'text-white/80' : 'text-slate-400'}`}>
                        {MONTHS_ES[d.getMonth()]}
                      </span>
                      <span className={`text-base font-black leading-none ${isToday ? 'text-white' : 'text-[#00A9CE]'}`}>
                        {d.getDate()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{s.label ?? s.cycles?.name ?? 'Sesión'}</p>
                      <p className="text-xs text-slate-400">{s.cycles?.name}</p>
                    </div>
                    {isToday && (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                        Hoy
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-cream rounded-xl border border-cream-deep p-4 text-center text-slate-600 text-sm font-serif italic">
              Por ahora, nada en agenda. Te avisamos cuando se sume un encuentro.
            </div>
          )}

          <Link href="/calendario" className="flex items-center justify-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors">
            <IoCalendarOutline size={16} />
            Abrir el calendario completo
          </Link>
        </div>
      </div>
    </div>
  );
}
