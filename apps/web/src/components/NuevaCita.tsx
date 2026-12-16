import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Ban, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, MousePointerClick, Search, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { cx, diaLima, hora, mediodia, soles, documento } from '../lib/formato';
import { diasEntre, SelectorFecha } from './Calendario';
import { LIBRES } from '../lib/citas';
import type { Bloqueo, Cita, Doctor, ItemPlan, PacienteResumen, Sede } from '../lib/tipos';
import { bloqueosDelDia, fueraDeTurno, tramosSinAtencion, turnosDe } from '../lib/disponibilidad';
import { useConfirmar } from '../lib/confirmar';
import { NuevoPaciente } from './NuevoPaciente';
import { Aviso, Avatar, Boton, CLASE_CAMPO, Insignia, Portal } from './ui';

const fSemana = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short' });
const fNumero = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric' });
const fMes = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'long' });
const fLargo = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' });
const DURACIONES = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180];
const INICIO = 8 * 60, FIN = 20 * 60, PX_MIN = 1.1, PASO = 15; // la jornada, la escala y el redondeo de la línea de tiempo
const JORNADA = FIN - INICIO;

const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
const minutosDe = (iso: string) => { const [h, m] = hora(iso).split(':').map(Number); return h * 60 + m; };
const aTexto = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const descripcionCorta = (t: ItemPlan) => (t.pieza && /^\d+$/.test(t.pieza) && !t.descripcion.includes(t.pieza) ? `${t.descripcion} · ${t.pieza}` : t.descripcion);
const cruza = (a: number, b: number, citas: Cita[]) => citas.some((c) => a < minutosDe(c.fin) && b > minutosDe(c.inicio));

export interface PropsNuevaCita {
  cerrar: () => void;
  pacienteId?: number;
  /** Procedimientos del plan ya marcados (al agendar una sesión). */
  tratamientoIds?: number[];
  doctorId?: number;
  dia?: string;
  /** Hora ya elegida (minutos del día), al hacer clic en un hueco libre de la agenda. */
  hora?: number;
  /** Si viene, no se crea una cita: se mueve esta a otro día, hora o doctor. */
  reprogramar?: Cita;
  alListo?: () => void;
}

/**
 * Nueva cita, visual: a la izquierda quién y qué; a la derecha la semana (con lo cargado
 * que está cada día) y la jornada de cada doctor. Se hace clic en un hueco libre y listo.
 */
export function NuevaCita({ cerrar, pacienteId: pacienteDado, tratamientoIds = [], dia: diaDado, doctorId: doctorDado, hora: horaDada, reprogramar: mover, alListo }: PropsNuevaCita) {
  const pacienteInicial = mover?.paciente.id ?? pacienteDado;
  const diaInicial = mover ? diaDe(mover.inicio) : diaDado;
  const duracionOriginal = mover ? minutosDe(mover.fin) - minutosDe(mover.inicio) : null;
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const [paciente, setPaciente] = useState<PacienteResumen | null>(null);
  const pacienteId = pacienteInicial ?? paciente?.id ?? null;
  const doctores = useQuery(consultas.doctores());
  const [dia, setDia] = useState(diaInicial && diaInicial >= diaLima() ? diaInicial : diaLima(1));
  const [semana, setSemana] = useState(0);
  const [eleccion, setEleccion] = useState<{ doctorId: number; inicio: number } | null>(
    () => (doctorDado && horaDada != null && diaInicial && diaInicial >= diaLima() ? { doctorId: doctorDado, inicio: horaDada } : null));
  const [elegidos, setElegidos] = useState<Set<number>>(new Set(tratamientoIds));
  const [duracion, setDuracion] = useState<number | null>(duracionOriginal);
  const [motivoLibre, setMotivoLibre] = useState('');

  const ficha = useQuery({ ...consultas.paciente(pacienteId ?? 0), enabled: !!pacienteId });
  const plan = useQuery({ ...consultas.plan(pacienteId ?? 0), enabled: !!pacienteId });

  // Los 7 días de la semana visible, cada uno con sus citas (para la barra de carga)
  const dias = Array.from({ length: 7 }, (_, i) => diaLima(semana * 7 + i));
  const semanaCitas = useQueries({ queries: dias.map((d) => consultas.citasDia(d, usuario!.sedeId)) });
  const delDia = useQuery(consultas.citasDia(dia, usuario!.sedeId));
  const clinica = useQuery(consultas.clinica());
  const bloqueos = useQuery(consultas.bloqueos(dia, dia));
  const confirmar = useConfirmar();

  const pendientes = (plan.data?.tratamientos ?? []).filter((t) => t.estado !== 'completado');
  const libres = pendientes.filter((t) => !t.cita || LIBRES.includes(t.cita.estado) || elegidos.has(t.id));
  const seleccion = pendientes.filter((t) => elegidos.has(t.id));
  const calculada = Math.max(30, seleccion.reduce((s, t) => s + t.duracionMin, 0));
  const minutos = duracion ?? calculada;
  const precio = seleccion.reduce((s, t) => s + t.precio, 0);
  const motivo = seleccion.length ? seleccion.map(descripcionCorta).join(' + ') : motivoLibre.trim() || 'Consulta y evaluación';

  // Si cambia el día o la duración y la hora elegida ya no entra, se suelta
  // Al reprogramar, la propia cita no cuenta como ocupada
  const citasDe = (doctorId: number) => (delDia.data ?? []).filter((c) => c.doctor.id === doctorId && !LIBRES.includes(c.estado) && c.id !== mover?.id);
  useEffect(() => {
    if (eleccion && (eleccion.inicio + minutos > FIN || cruza(eleccion.inicio, eleccion.inicio + minutos, citasDe(eleccion.doctorId)))) setEleccion(null);
  }, [minutos, delDia.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const crear = useMutation({
    // forzar: agendar fuera del horario del doctor, después de confirmarlo
    mutationFn: (forzar: boolean = false) => mover ? api(`/citas/${mover.id}/reprogramar`, {
      method: 'PATCH',
      body: { doctorId: eleccion!.doctorId, inicio: `${dia}T${aTexto(eleccion!.inicio)}:00-05:00`, duracionMin: minutos, forzar },
    }) : api('/citas', {
      body: {
        pacienteId, doctorId: eleccion!.doctorId, inicio: `${dia}T${aTexto(eleccion!.inicio)}:00-05:00`,
        duracionMin: minutos, motivo: motivo.slice(0, 200), tratamientoIds: [...elegidos], forzar,
      },
    }),
    onError: async (e) => {
      if ((e as ApiError).codigo !== 'fuera_de_horario') return;
      const si = await confirmar({ titulo: 'Fuera del horario', mensaje: (e as ApiError).message.replace(' ¿Agendar igual?', ''), textoBoton: 'Agendar igual', tono: 'aviso' });
      if (si) crear.mutate(true); else crear.reset();
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['citas'] });
      cliente.invalidateQueries({ queryKey: ['plan', pacienteId] });
      cliente.invalidateQueries({ queryKey: ['resumen'] });
      cliente.invalidateQueries({ queryKey: ['recordatorios'] });
      cerrar();
      alListo?.();
    },
  });
  const [pasoMovil, setPasoMovil] = useState<'datos' | 'horario'>('datos');
  const error = (crear.error as ApiError | null)?.codigo === 'fuera_de_horario' ? null : crear.error as ApiError | null;
  const doctorElegido = doctores.data?.find((d) => d.id === eleccion?.doctorId);

  return (
    <Portal>
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/40 sm:p-4" onClick={cerrar}>
      <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="grid h-[100dvh] w-full max-w-6xl grid-cols-1 overflow-hidden bg-white/95 shadow-2xl backdrop-blur-2xl sm:h-[min(860px,94vh)] sm:rounded-[28px] lg:grid-cols-[340px_minmax(0,1fr)]">

        {/* ── Izquierda: quién y qué ── */}
        {/* En el celular se ve una columna a la vez: primero los datos, luego el día y la hora */}
        <div className={cx('min-h-0 flex-col border-line lg:flex lg:border-r', pasoMovil === 'datos' ? 'flex' : 'hidden')}>
          <div className="flex items-center gap-3 px-5 pb-3 pt-5">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><CalendarPlus className="size-5" /></span>
            <h2 className="flex-1 text-lg font-bold">{mover ? 'Reprogramar cita' : 'Nueva cita'}</h2>
            <button onClick={cerrar} aria-label="Cerrar" className="rounded-lg p-1 text-muted hover:bg-canvas lg:hidden"><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4">
            <Bloque titulo="Paciente">
              {pacienteId && ficha.data ? (
                <div className="rounded-xl border border-line px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar nombre={`${ficha.data.nombres} ${ficha.data.apellidos}`} color="#2B59D9" tamano={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{ficha.data.nombres} {ficha.data.apellidos}</p>
                      <p className="text-xs text-muted">{documento(ficha.data)} · {ficha.data.hc}</p>
                    </div>
                    {!pacienteInicial && <button onClick={() => { setPaciente(null); setElegidos(new Set()); }} className="text-xs font-semibold text-brand">Cambiar</button>}
                  </div>
                  {ficha.data.alergias && <div className="mt-2"><Insignia tono="danger">Alergia: {ficha.data.alergias}</Insignia></div>}
                </div>
              ) : <ElegirPaciente alElegir={setPaciente} />}
            </Bloque>

            {mover ? (
              <Bloque titulo="Cita actual">
                <div className="rounded-xl bg-canvas px-3 py-2.5 text-[13px]">
                  <p className="font-bold">{mover.motivo}</p>
                  <p className="text-muted">{fLargo.format(new Date(mover.inicio))} · {hora(mover.inicio)} – {hora(mover.fin)}</p>
                  <p className="text-muted">{mover.doctor.nombre}</p>
                </div>
                {mover.solicitud && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-[12.5px] font-semibold text-danger">El paciente pidió: “{mover.solicitud}”</p>}
                <p className="mt-2 text-[11.5px] text-muted">Al moverla queda pendiente de confirmar y se puede volver a enviar el recordatorio.</p>
              </Bloque>
            ) : (
            <Bloque titulo="¿Qué se hará?">
              {!pacienteId ? <p className="text-sm text-subtle">Elige primero al paciente.</p>
                : plan.isLoading ? <p className="text-sm text-muted">Cargando su plan…</p>
                : libres.length ? (
                  <ul className="space-y-1.5">
                    {libres.map((t) => {
                      const si = elegidos.has(t.id);
                      return (
                        <li key={t.id}>
                          <button type="button" onClick={() => { const s = new Set(elegidos); if (si) s.delete(t.id); else s.add(t.id); setElegidos(s); setDuracion(null); }}
                            className={cx('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] ring-1 ring-inset transition',
                              si ? 'bg-brand-soft ring-brand' : 'bg-white ring-line hover:ring-subtle')}>
                            <span className={cx('grid size-4 shrink-0 place-items-center rounded border', si ? 'border-brand bg-brand text-white' : 'border-subtle')}>
                              {si && <Check className="size-3" />}
                            </span>
                            <span className="min-w-0 flex-1 font-semibold leading-tight">{descripcionCorta(t)}</span>
                            <span className="text-[11px] text-muted">{t.sesion ? `S${t.sesion} · ` : ''}{t.duracionMin}′</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="text-sm text-muted">No tiene pendientes sin agendar.</p>}
              {pacienteId && !seleccion.length && (
                <input value={motivoLibre} onChange={(e) => setMotivoLibre(e.target.value)} placeholder="Motivo: evaluación, control, dolor…" className={cx(CLASE_CAMPO, 'mt-2.5')} />
              )}
            </Bloque>
            )}

            <Bloque titulo="Duración">
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...DURACIONES, calculada])].sort((a, b) => a - b).filter((d) => d <= 180).map((d) => (
                  <button key={d} type="button" onClick={() => setDuracion(d)}
                    className={cx('rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset transition',
                      minutos === d ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
                    {d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}`}{d === calculada && seleccion.length > 0 ? ' ✓' : ''}
                  </button>
                ))}
              </div>
            </Bloque>
          </div>

          {/* Resumen */}
          <div className="space-y-3 border-t border-line bg-canvas/60 px-5 py-4">
            <AnimatePresence mode="wait" initial={false}>
              {eleccion ? (
                <motion.div key="si" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-3"
                  onClick={() => setPasoMovil('horario')}>
                  {doctorElegido && <Avatar nombre={doctorElegido.nombre} color={doctorElegido.color} tamano={36} />}
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{fLargo.format(new Date(mediodia(dia))).replace(/^./, (c) => c.toUpperCase())}</p>
                    <p className="text-[13px] text-muted">{aTexto(eleccion.inicio)} – {aTexto(eleccion.inicio + minutos)} · {doctorElegido?.nombre}</p>
                  </div>
                </motion.div>
              ) : (
                <motion.div key="no" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <p className="hidden items-center gap-2 text-[13px] text-muted lg:flex">
                    <MousePointerClick className="size-4" /> Haz clic en un espacio libre de la agenda
                  </p>
                  <Boton variante="suave" className="w-full lg:hidden" onClick={() => setPasoMovil('horario')}>
                    <CalendarPlus className="size-4" /> Elegir día y hora
                  </Boton>
                </motion.div>
              )}
            </AnimatePresence>
            {precio > 0 && <p className="text-xs text-muted">Valor de lo agendado: <b className="text-ink">{soles(precio)}</b></p>}
            {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
            <div className="flex gap-2">
              <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
              <Boton className="flex-1" disabled={!pacienteId || !eleccion} cargando={crear.isPending} onClick={() => crear.mutate(false)}>
                <Check className="size-4" /> {mover ? 'Mover cita' : 'Crear cita'}
              </Boton>
            </div>
          </div>
        </div>

        {/* ── Derecha: semana y jornada ── */}
        <div className={cx('min-h-0 flex-col lg:flex', pasoMovil === 'horario' ? 'flex' : 'hidden')}>
          <div className="flex items-center gap-2 px-3 pt-4 sm:px-5 sm:pt-5">
            <button onClick={() => setPasoMovil('datos')} aria-label="Volver a los datos de la cita"
              className="rounded-lg p-1.5 text-muted hover:bg-canvas lg:hidden"><ArrowLeft className="size-5" /></button>
            <button onClick={() => setSemana((s) => Math.max(0, s - 1))} disabled={semana === 0} aria-label="Semana anterior"
              className="rounded-lg border border-line p-1.5 disabled:opacity-30"><ChevronLeft className="size-4" /></button>
            <p className="min-w-0 flex-1 text-center text-sm font-bold sm:min-w-44 sm:flex-none">{fMes.format(new Date(mediodia(dias[0])))} – {fMes.format(new Date(mediodia(dias[6])))}</p>
            <button onClick={() => setSemana((s) => s + 1)} aria-label="Semana siguiente" className="rounded-lg border border-line p-1.5"><ChevronRight className="size-4" /></button>
            <SelectorFecha valor={dia} minimo={diaLima()} sedeId={usuario!.sedeId} alinear="izquierda"
              alElegir={(d) => { setDia(d); setSemana(Math.floor(diasEntre(diaLima(), d) / 7)); setEleccion(null); }} />
            <span className="hidden flex-1 sm:block" />
            <button onClick={cerrar} aria-label="Cerrar" className="hidden rounded-lg p-1 text-muted hover:bg-canvas lg:block"><X className="size-5" /></button>
          </div>

          <div className="grid grid-cols-7 gap-1 px-3 pb-3 pt-3 sm:gap-2 sm:px-5">
            {dias.map((d, i) => {
              const citas = (semanaCitas[i]?.data ?? []).filter((c) => !LIBRES.includes(c.estado));
              const ocupado = citas.reduce((s, c) => s + (minutosDe(c.fin) - minutosDe(c.inicio)), 0);
              const capacidad = JORNADA * Math.max(1, doctores.data?.length ?? 1);
              const carga = Math.min(1, ocupado / capacidad);
              const activo = d === dia;
              const domingo = new Date(mediodia(d)).getUTCDay() === 0;
              return (
                <motion.button key={d} type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => { setDia(d); setEleccion(null); }}
                  className={cx('relative overflow-hidden rounded-xl px-1 pb-2.5 pt-2 text-center ring-1 ring-inset transition sm:px-2',
                    activo ? 'bg-brand text-white ring-brand' : 'bg-white ring-line hover:ring-brand/50', domingo && !activo && 'bg-canvas')}>
                  <span className={cx('block text-[11px] font-semibold uppercase', activo ? 'text-white/80' : 'text-muted')}>
                    {d === diaLima() ? 'Hoy' : d === diaLima(1) ? 'Mañana' : fSemana.format(new Date(mediodia(d))).replace('.', '')}
                  </span>
                  <span className="block text-xl font-extrabold leading-tight sm:text-2xl">{fNumero.format(new Date(mediodia(d)))}</span>
                  <span className={cx('block text-[11px]', activo ? 'text-white/80' : 'text-muted')}>{citas.length ? `${citas.length} cita${citas.length > 1 ? 's' : ''}` : 'Libre'}</span>
                  <span className={cx('mt-1.5 block h-1.5 overflow-hidden rounded-full', activo ? 'bg-white/25' : 'bg-canvas')}>
                    <motion.span className={cx('block h-full rounded-full', activo ? 'bg-white' : carga > 0.7 ? 'bg-danger' : carga > 0.4 ? 'bg-warn' : 'bg-ok')}
                      initial={{ width: 0 }} animate={{ width: `${Math.max(carga * 100, citas.length ? 6 : 0)}%` }} />
                  </span>
                </motion.button>
              );
            })}
          </div>

          <Jornada dia={dia} doctores={doctores.data ?? []} citasDe={citasDe} minutos={minutos} clinica={clinica.data} bloqueos={bloqueos.data}
            eleccion={eleccion} cargando={delDia.isLoading}
            alElegir={(e) => { setEleccion(e); if (window.matchMedia('(max-width: 1023px)').matches) setTimeout(() => setPasoMovil('datos'), 250); }}
            antes={mover && diaDe(mover.inicio) === dia ? mover : null} etiqueta={mover ? 'Nuevo horario' : 'Nueva cita'} />
        </div>
      </motion.div>
    </div>
    </Portal>
  );
}

// ───────── La jornada del día: una columna por doctor ─────────
function Jornada({ dia, doctores, citasDe, minutos, eleccion, alElegir, cargando, antes, etiqueta, clinica, bloqueos }: {
  dia: string; doctores: Doctor[]; citasDe: (id: number) => Cita[]; minutos: number; antes?: Cita | null; etiqueta: string;
  clinica?: Sede; bloqueos?: Bloqueo[];
  eleccion: { doctorId: number; inicio: number } | null; alElegir: (e: { doctorId: number; inicio: number }) => void; cargando: boolean;
}) {
  const [fantasma, setFantasma] = useState<{ doctorId: number; inicio: number; libre: boolean; pasada: boolean; bloqueo?: string; fuera?: boolean } | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const esHoy = dia === diaLima();
  const ahora = minutosDe(new Date().toISOString());
  const desde = esHoy ? Math.ceil((ahora + 5) / PASO) * PASO : INICIO; // no se agenda en el pasado

  // Al cambiar de día, se muestra la mañana (o la hora actual si es hoy)
  useEffect(() => {
    caja.current?.scrollTo({ top: Math.max(0, ((esHoy ? ahora : INICIO + 60) - INICIO - 60) * PX_MIN), behavior: 'smooth' });
  }, [dia]); // eslint-disable-line react-hooks/exhaustive-deps

  const posicion = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const min = INICIO + Math.floor((e.clientY - r.top) / PX_MIN / PASO) * PASO;
    return Math.min(Math.max(min, INICIO), FIN - minutos);
  };
  const horas = Array.from({ length: JORNADA / 60 + 1 }, (_, i) => INICIO / 60 + i);

  return (
    <div ref={caja} className="relative min-h-0 flex-1 overflow-y-auto border-t border-line">
      {/* Cabecera de doctores */}
      <div className="sticky top-0 z-20 grid border-b border-line bg-white/95 backdrop-blur" style={{ gridTemplateColumns: `56px repeat(${doctores.length}, minmax(0,1fr))` }}>
        <span />
        {doctores.map((d) => (
          <div key={d.id} className="flex min-w-0 items-center gap-2 px-2 py-2.5 sm:px-3">
            <Avatar nombre={d.nombre} color={d.color} tamano={26} />
            <span className="min-w-0 truncate text-[13px] font-bold">{d.nombre}</span>
            <span className="ml-auto hidden shrink-0 text-[11px] text-muted sm:inline">{citasDe(d.id).length} citas</span>
          </div>
        ))}
      </div>

      <div className="relative grid" style={{ gridTemplateColumns: `56px repeat(${doctores.length}, minmax(0,1fr))`, height: JORNADA * PX_MIN }}>
        {/* Horas */}
        <div className="relative">
          {horas.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] font-medium text-subtle" style={{ top: (h * 60 - INICIO) * PX_MIN }}>{h}:00</span>
          ))}
        </div>

        {doctores.map((d) => {
          const citas = citasDe(d.id);
          const elegido = eleccion?.doctorId === d.id;
          const f = fantasma?.doctorId === d.id ? fantasma : null;
          const turnos = turnosDe(d, clinica);
          const bl = bloqueosDelDia(bloqueos, d.id, dia);
          const bloqueoEn = (a: number, b: number) => bl.find((x) => a < x.b && b > x.a);
          const sePuede = (a: number) => a >= desde && !cruza(a, a + minutos, citas) && !bloqueoEn(a, a + minutos);
          return (
            <div key={d.id} className="relative cursor-crosshair border-l border-line"
              onMouseMove={(e) => {
                const inicio = posicion(e);
                const b = bloqueoEn(inicio, inicio + minutos);
                setFantasma({ doctorId: d.id, inicio, libre: sePuede(inicio), pasada: inicio < desde, bloqueo: b ? b.motivo || 'Bloqueado' : undefined, fuera: fueraDeTurno(turnos, dia, inicio, inicio + minutos) });
              }}
              onMouseLeave={() => setFantasma(null)}
              onClick={(e) => { const inicio = posicion(e); if (sePuede(inicio)) alElegir({ doctorId: d.id, inicio }); }}>
              {/* Fuera de su horario (se puede agendar igual, con aviso) y bloqueos (no se puede) */}
              {tramosSinAtencion(turnos, dia, INICIO, FIN).map(([a, b]) => (
                <span key={`n${a}`} className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,rgba(148,163,184,0.10),rgba(148,163,184,0.10)_6px,rgba(148,163,184,0.24)_6px,rgba(148,163,184,0.24)_12px)]"
                  style={{ top: (a - INICIO) * PX_MIN, height: (b - a) * PX_MIN }}>
                  {b - a >= 40 && <span className="absolute left-1.5 top-1 text-[10px] font-semibold text-subtle">No atiende</span>}
                </span>
              ))}
              {bl.map((x) => {
                const a = Math.max(x.a, INICIO), b = Math.min(x.b, FIN);
                return b > a ? (
                  <span key={`b${x.id}`} className="pointer-events-none absolute inset-x-1 rounded-lg border border-dashed border-subtle/70 bg-canvas/90 px-2 py-1"
                    style={{ top: (a - INICIO) * PX_MIN + 1, height: (b - a) * PX_MIN - 2 }}>
                    <span className="flex items-center gap-1 truncate text-[10.5px] font-bold text-muted"><Ban className="size-3" /> {x.motivo || 'Bloqueado'}</span>
                  </span>
                ) : null;
              })}
              {/* Líneas de hora y media hora */}
              {horas.slice(0, -1).map((h) => (
                <span key={h} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: (h * 60 - INICIO) * PX_MIN }}>
                  <span className="absolute inset-x-0 border-t border-dashed border-line/60" style={{ top: 30 * PX_MIN }} />
                </span>
              ))}
              {/* Lo que ya pasó hoy */}
              {esHoy && desde > INICIO && (
                <span className="pointer-events-none absolute inset-x-0 top-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgba(148,163,179,0.12)_6px,rgba(148,163,179,0.12)_12px)]"
                  style={{ height: (Math.min(desde, FIN) - INICIO) * PX_MIN }} />
              )}
              {/* Citas existentes */}
              {citas.map((c) => {
                const a = minutosDe(c.inicio), b = minutosDe(c.fin);
                return (
                  <div key={c.id} className="pointer-events-none absolute inset-x-1.5 overflow-hidden rounded-lg border-l-[3px] bg-canvas px-2 py-1"
                    style={{ top: (a - INICIO) * PX_MIN + 1, height: (b - a) * PX_MIN - 2, borderColor: d.color }}>
                    <p className="truncate text-[11px] font-bold text-muted">{hora(c.inicio)} · {c.paciente.nombres.split(' ')[0]} {c.paciente.apellidos.split(' ')[0]}</p>
                    {b - a >= 40 && <p className="truncate text-[10px] text-subtle">{c.motivo}</p>}
                  </div>
                );
              })}
              {/* Dónde estaba la cita que se reprograma */}
              {antes?.doctor.id === d.id && (
                <div className="pointer-events-none absolute inset-x-1.5 rounded-lg border-2 border-dashed border-subtle/60 px-2 py-1 text-[11px] font-bold text-subtle"
                  style={{ top: (minutosDe(antes.inicio) - INICIO) * PX_MIN + 1, height: (minutosDe(antes.fin) - minutosDe(antes.inicio)) * PX_MIN - 2 }}>
                  Antes · {hora(antes.inicio)}
                </div>
              )}
              {/* Vista previa al pasar el mouse */}
              {f && !(elegido && eleccion!.inicio === f.inicio) && (
                <div className={cx('pointer-events-none absolute inset-x-1.5 z-10 flex items-start rounded-lg border-2 border-dashed px-2 py-1 text-[11px] font-bold',
                  !f.libre ? 'border-danger bg-white/80 text-danger' : f.fuera ? 'border-warn bg-warn-soft/90 text-warn' : 'border-brand bg-brand/10 text-brand')}
                  style={{ top: (f.inicio - INICIO) * PX_MIN, height: minutos * PX_MIN }}>
                  {f.libre ? `${aTexto(f.inicio)} – ${aTexto(f.inicio + minutos)}${f.fuera ? ' · fuera de horario' : ''}`
                    : f.pasada ? 'Hora pasada' : f.bloqueo ? `Bloqueado: ${f.bloqueo}` : 'Se cruza con otra cita'}
                </div>
              )}
              {/* Elegida */}
              <AnimatePresence>
                {elegido && (
                  <motion.div key={eleccion!.inicio} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                    className="pointer-events-none absolute inset-x-1.5 z-10 rounded-lg px-2.5 py-1.5 text-white shadow-lg"
                    style={{ top: (eleccion!.inicio - INICIO) * PX_MIN, height: minutos * PX_MIN, background: d.color }}>
                    <p className="flex items-center gap-1 text-xs font-extrabold"><Check className="size-3.5" /> {aTexto(eleccion!.inicio)} – {aTexto(eleccion!.inicio + minutos)}</p>
                    {minutos >= 30 && <p className="text-[11px] opacity-90">{etiqueta}</p>}
                  </motion.div>
                )}
              </AnimatePresence>
              {/* Ahora */}
              {esHoy && ahora > INICIO && ahora < FIN && (
                <span className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger" style={{ top: (ahora - INICIO) * PX_MIN }} />
              )}
            </div>
          );
        })}
        {cargando && <div className="absolute inset-0 z-30 grid place-items-center bg-white/60 text-sm text-muted"><Clock className="size-5 animate-spin" /></div>}
      </div>
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-bold">{titulo}</h3>
      {children}
    </section>
  );
}

function ElegirPaciente({ alElegir }: { alElegir: (p: PacienteResumen) => void }) {
  const [q, setQ] = useState('');
  const [b, setB] = useState('');
  const [registrando, setRegistrando] = useState(false);
  useEffect(() => { const t = setTimeout(() => setB(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  const lista = useQuery({ ...consultas.pacientes(b), enabled: b.length >= 2 });
  return (
    <div>
      <label className="relative block">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, DNI o historia" className={cx(CLASE_CAMPO, 'pl-10')} />
      </label>
      {b.length >= 2 && (
        <ul className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-line">
          {lista.data?.slice(0, 6).map((p) => (
            <li key={p.id}>
              <button onClick={() => alElegir(p)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-canvas">
                <span className="flex-1 text-sm font-semibold">{p.nombres} {p.apellidos}</span>
                <span className="text-xs text-muted">{documento(p)}</span>
              </button>
            </li>
          ))}
          {lista.data && !lista.data.length && <li className="px-3 py-2 text-sm text-muted">No está registrado.</li>}
        </ul>
      )}
      {/* ¿Es nuevo? Se registra aquí mismo y se sigue con la cita */}
      <button type="button" onClick={() => setRegistrando(true)}
        className={cx('mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-[13px] font-semibold transition',
          lista.data && !lista.data.length ? 'border-brand bg-brand-soft text-brand' : 'border-line text-muted hover:text-ink')}>
        <UserPlus className="size-4" /> Registrar paciente nuevo
      </button>
      {registrando && (
        <NuevoPaciente dniInicial={/^\d{8}$/.test(q.trim()) ? q.trim() : ''} cerrar={() => setRegistrando(false)}
          alCrear={(p) => { setRegistrando(false); alElegir(p); }} />
      )}
    </div>
  );
}
