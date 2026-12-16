import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban, Brush, CalendarClock, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ClipboardX, Crown, Eye, EyeOff, Maximize2, Minimize2,
  Plus, Scissors, Smile, Sparkles, Stethoscope, Syringe, X, type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { AccionAtencion } from '../components/AccionAtencion';
import { BloquearHorario } from '../components/BloquearHorario';
import { SelectorFecha } from '../components/Calendario';
import { DetalleCita } from '../components/DetalleCita';
import { Pagina } from '../components/Layout';
import { Simbolo } from '../components/Logo';
import { NuevaCita } from '../components/NuevaCita';
import { Avatar, Boton, Cargando, ESTADO_CITA, Tarjeta } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LIBRES } from '../lib/citas';
import { useConfirmar } from '../lib/confirmar';
import { consultas } from '../lib/consultas';
import { bloqueosDelDia, diaSemana, rangoDeHoras, tramosQueAtiende, tramosSinAtencion, turnosDe } from '../lib/disponibilidad';
import { cx, diaLima, fechaLarga, hora, mediodia } from '../lib/formato';
import { DIAS_CORTOS } from '../lib/horario';
import type { Bloqueo, Cita, Doctor, EstadoCita, Sede } from '../lib/tipos';

const FONDO: Record<string, string> = {
  ok: 'bg-ok-soft border-ok', warn: 'bg-warn-soft border-warn', danger: 'bg-danger-soft border-danger',
  info: 'bg-info-soft border-info', brand: 'bg-brand-soft border-brand', neutro: 'bg-canvas border-subtle',
};
const TONO_CHIP: Record<string, string> = {
  ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info', brand: 'bg-brand-soft text-brand', neutro: 'bg-canvas text-muted',
};
const PUNTO: Record<string, string> = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', info: 'bg-info', brand: 'bg-brand', neutro: 'bg-subtle' };
const RAYAS = 'bg-[repeating-linear-gradient(135deg,rgba(148,163,184,0.10),rgba(148,163,184,0.10)_6px,rgba(148,163,184,0.22)_6px,rgba(148,163,184,0.22)_12px)]';

/** Minutos del día (hora de Lima). */
const minutosDe = (iso: string) => { const [h, m] = hora(iso).split(':').map(Number); return h * 60 + m; };
const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
const sumar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Lunes de la semana del día. */
const lunesDe = (dia: string) => sumar(dia, -((diaSemana(dia) + 6) % 7));
const fCorto = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short' });

type Vista = 'dia' | 'semana';
const LLAVE_VISTA = 'odonto.agendaVista';
function vistaGuardada(): Vista {
  try { return localStorage.getItem(LLAVE_VISTA) === 'semana' ? 'semana' : 'dia'; } catch { return 'dia'; }
}

export function Agenda() {
  const { usuario } = useAuth();
  // /agenda?fecha=AAAA-MM-DD&cita=ID abre ese día y esa cita (desde el plan de tratamiento, por ejemplo)
  const [params, setParams] = useSearchParams();
  const fechaUrl = params.get('fecha');
  const [dia, setDiaEstado] = useState(() => (fechaUrl && /^\d{4}-\d{2}-\d{2}$/.test(fechaUrl) ? fechaUrl : diaLima()));
  const [direccion, setDireccion] = useState(0);
  const setDia = (d: string) => { setDireccion(d > dia ? 1 : d < dia ? -1 : 0); setDiaEstado(d); };
  const [vista, setVistaEstado] = useState<Vista>(() => (params.get('cita') ? 'dia' : vistaGuardada()));
  const setVista = (v: Vista) => { setVistaEstado(v); try { localStorage.setItem(LLAVE_VISTA, v); } catch { /* sin almacenamiento */ } };
  const [nueva, setNueva] = useState<{ doctorId?: number; hora?: number } | null>(null);
  const [bloqueando, setBloqueando] = useState(false);
  const [abiertaId, setAbiertaId] = useState<number | null>(() => Number(params.get('cita')) || null);
  useEffect(() => { if (fechaUrl || params.get('cita')) setParams({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [verLibres, setVerLibres] = useState(false);
  const [filtroDoctor, setFiltroDoctor] = useState<number | null>(usuario?.rol === 'doctor' ? usuario.id : null);
  const [completa, setCompleta] = usePantallaCompleta();

  const lunes = lunesDe(dia);
  const doctores = useQuery(consultas.doctores());
  const clinica = useQuery(consultas.clinica());
  const citasDia = useQuery({ ...consultas.citasDia(dia, usuario!.sedeId), enabled: vista === 'dia' });
  // La semana se pide siempre: en la vista de día alimenta la tira de días con sus puntitos
  const citasSemana = useQuery(consultas.citasSemana(lunes, usuario!.sedeId));
  const bloqueos = useQuery(vista === 'dia' ? consultas.bloqueos(dia, dia) : consultas.bloqueos(lunes, sumar(lunes, 6)));
  const citas = vista === 'dia' ? citasDia : citasSemana;

  const todas = citas.data ?? [];
  const liberadas = todas.filter((c) => LIBRES.includes(c.estado)).length;
  const visibles = (verLibres ? todas : todas.filter((c) => !LIBRES.includes(c.estado)))
    .filter((c) => vista === 'dia' || !filtroDoctor || c.doctor.id === filtroDoctor);
  const abierta = todas.find((c) => c.id === abiertaId) ?? null;
  const cuenta = (e: EstadoCita) => todas.filter((c) => c.estado === e).length;
  const piden = cuenta('reprogramar');

  const mover = (n: number) => setDia(sumar(dia, vista === 'semana' ? n * 7 : n));
  const esHoy = dia === diaLima();
  const titulo = vista === 'dia' ? fechaLarga(mediodia(dia)) : `${fCorto.format(new Date(mediodia(lunes)))} – ${fCorto.format(new Date(mediodia(sumar(lunes, 6))))}`;

  // Atajos: ← → cambian de día, F pantalla completa, T vuelve a hoy
  const hayModal = !!(abierta || nueva || bloqueando);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (hayModal || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable) return;
      if (e.key === 'f' || e.key === 'F') setCompleta(!completa);
      else if (e.key === 'ArrowLeft') mover(-1);
      else if (e.key === 'ArrowRight') mover(1);
      else if (e.key === 't' || e.key === 'T') setDia(diaLima());
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const barra = (
    <div className="flex flex-wrap items-center gap-3">
      <div role="tablist" className="relative flex gap-1 rounded-full bg-white p-1 ring-1 ring-line">
        {(['dia', 'semana'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
            className={cx('relative rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors', vista === v ? 'text-white' : 'text-muted hover:text-ink')}>
            {vista === v && <motion.span layoutId="vista-agenda" className="absolute inset-0 rounded-full bg-brand" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{v === 'dia' ? 'Día' : 'Semana'}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <BotonRedondo onClick={() => mover(-1)} etiqueta={vista === 'dia' ? 'Día anterior (←)' : 'Semana anterior (←)'}><ChevronLeft className="size-4" /></BotonRedondo>
        <SelectorFecha valor={dia} sedeId={usuario!.sedeId} alElegir={setDia}
          className="flex min-w-48 items-center justify-center gap-2 rounded-lg px-2 py-1 text-[15px] font-bold hover:bg-white">
          <CalendarDays className="size-4 text-brand" /> {titulo}
        </SelectorFecha>
        <BotonRedondo onClick={() => mover(1)} etiqueta={vista === 'dia' ? 'Día siguiente (→)' : 'Semana siguiente (→)'}><ChevronRight className="size-4" /></BotonRedondo>
        <AnimatePresence>
          {(vista === 'dia' ? !esHoy : lunes !== lunesDe(diaLima())) && (
            <motion.button initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => setDia(diaLima())} title="Volver a hoy (T)" className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">Hoy</motion.button>
          )}
        </AnimatePresence>
      </div>
      <span className="flex-1" />
      <div className="flex flex-wrap items-center gap-1.5">
        {(['confirmada', 'pendiente', 'en_consulta', 'atendida'] as const).filter((e) => cuenta(e)).map((e) => (
          <span key={e} className={cx('rounded-full px-3 py-1 text-xs font-semibold', TONO_CHIP[ESTADO_CITA[e].tono])}>{cuenta(e)} {ESTADO_CITA[e].texto.toLowerCase()}</span>
        ))}
        {piden > 0 && (
          <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-danger px-3 py-1 text-xs font-bold text-white">
            <CalendarClock className="size-3.5" /> {piden} {piden === 1 ? 'pide' : 'piden'} otra fecha
          </span>
        )}
        {liberadas > 0 && (
          <button onClick={() => setVerLibres((v) => !v)} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-muted ring-1 ring-line hover:text-ink">
            {verLibres ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />} {verLibres ? 'Ocultar' : 'Ver'} {liberadas} cancelada{liberadas > 1 ? 's' : ''} / no vino
          </button>
        )}
        <button onClick={() => setCompleta(!completa)} title={completa ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)'}
          className={cx('hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition md:inline-flex',
            completa ? 'bg-ink text-white ring-ink' : 'bg-white text-muted ring-line hover:text-ink')}>
          {completa ? <><Minimize2 className="size-3.5" /> Salir</> : <><Maximize2 className="size-3.5" /> Pantalla completa</>}
        </button>
      </div>
    </div>
  );

  const contenido = (
    <>
      {barra}
      {vista === 'dia' && (
        <TiraSemana lunes={lunes} dia={dia} citas={citasSemana.data} soloDoctor={usuario?.rol === 'doctor' ? usuario.id : null} elegir={setDia} />
      )}
      {vista === 'semana' && doctores.data && doctores.data.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <FiltroDoctor activo={filtroDoctor === null} onClick={() => setFiltroDoctor(null)}>Todos</FiltroDoctor>
          {doctores.data.map((d) => (
            <FiltroDoctor key={d.id} activo={filtroDoctor === d.id} onClick={() => setFiltroDoctor(d.id)}>
              <span className="size-2.5 rounded-full" style={{ background: d.color }} />{d.id === usuario?.id ? 'Yo' : d.nombre}
            </FiltroDoctor>
          ))}
        </div>
      )}

      <Tarjeta className="flex min-h-[460px] flex-1 flex-col overflow-hidden !p-0">
        {doctores.isLoading || citas.isLoading ? <div className="p-6"><Cargando filas={5} /></div> : vista === 'dia' ? (
          <VistaDia dia={dia} direccion={direccion} doctores={doctores.data!} citas={visibles} clinica={clinica.data} bloqueos={bloqueos.data}
            abrir={setAbiertaId} agendar={(doctorId, hora) => setNueva({ doctorId, hora })} />
        ) : (
          <VistaSemana lunes={lunes} direccion={direccion} doctores={doctores.data!} citas={visibles} clinica={clinica.data} bloqueos={bloqueos.data}
            doctorFiltro={filtroDoctor} abrir={setAbiertaId} irAlDia={(d) => { setDia(d); setVista('dia'); }} />
        )}
      </Tarjeta>
    </>
  );

  return (
    <Pagina titulo="Agenda" subtitulo={`${vista === 'dia' ? 'Día' : 'Semana'} · ${todas.length - liberadas} citas`}
      acciones={
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={() => setBloqueando(true)} title="Vacaciones, congreso, permiso…"><Ban className="size-4" /> <span className="hidden sm:inline">Bloquear horario</span></Boton>
          <Boton onClick={() => setNueva({})}><CalendarPlus className="size-4" /> <span className="hidden sm:inline">Nueva cita</span></Boton>
        </div>
      }>
      {completa ? createPortal(
        // Pantalla completa: solo la agenda, sin menú (ideal para la tele de recepción)
        <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}
          className="fixed inset-0 z-40 flex flex-col gap-3 bg-canvas p-3 md:p-5">
          <div className="flex items-center gap-3">
            <Simbolo tamano={30} />
            <p className="text-lg font-bold tracking-[-0.02em]">Agenda</p>
            <Reloj />
            <span className="flex-1" />
            <Boton chico onClick={() => setNueva({})}><CalendarPlus className="size-4" /> Nueva cita</Boton>
          </div>
          {contenido}
        </motion.div>, document.body,
      ) : contenido}
      <AnimatePresence>{abierta && <DetalleCita key={abierta.id} cita={abierta} cerrar={() => setAbiertaId(null)} />}</AnimatePresence>
      {nueva && <NuevaCita dia={dia >= diaLima() ? dia : undefined} doctorId={nueva.doctorId} hora={nueva.hora} cerrar={() => setNueva(null)} />}
      {bloqueando && <BloquearHorario dia={dia >= diaLima() ? dia : diaLima()} doctorId={filtroDoctor} cerrar={() => setBloqueando(false)} />}
    </Pagina>
  );
}

/** Pantalla completa: además de tapar el menú, pide al navegador ocupar todo el monitor. */
function usePantallaCompleta(): [boolean, (v: boolean) => void] {
  const [activa, setActiva] = useState(false);
  const cambiar = useCallback((v: boolean) => {
    setActiva(v);
    try {
      if (v && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
      if (!v && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    } catch { /* el navegador no lo permite: igual se tapa el menú */ }
  }, []);
  useEffect(() => {
    // Si sale con Esc del modo del navegador, también sale el de la agenda
    const alCambiar = () => { if (!document.fullscreenElement) setActiva(false); };
    document.addEventListener('fullscreenchange', alCambiar);
    return () => { document.removeEventListener('fullscreenchange', alCambiar); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);
  return [activa, cambiar];
}

function Reloj() {
  const [t, setT] = useState(() => hora(new Date().toISOString()));
  useEffect(() => { const i = setInterval(() => setT(hora(new Date().toISOString())), 15_000); return () => clearInterval(i); }, []);
  return <span className="rounded-full bg-white px-3 py-1 text-sm font-bold tabular-nums ring-1 ring-line">{t}</span>;
}

function BotonRedondo({ onClick, etiqueta, children }: { onClick: () => void; etiqueta: string; children: ReactNode }) {
  return (
    <motion.button whileTap={{ scale: 0.88 }} onClick={onClick} aria-label={etiqueta} title={etiqueta}
      className="grid size-8 place-items-center rounded-full border border-line bg-white transition hover:border-brand/40 hover:text-brand">{children}</motion.button>
  );
}

function FiltroDoctor({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={activo}
      className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition', activo ? 'bg-ink text-white' : 'bg-white ring-1 ring-inset ring-line hover:bg-canvas')}>
      {children}
    </button>
  );
}

/** Los 7 días de la semana con un puntito por cita, para saltar rápido. */
function TiraSemana({ lunes, dia, citas, soloDoctor, elegir }: { lunes: string; dia: string; citas?: Cita[]; soloDoctor: number | null; elegir: (d: string) => void }) {
  const hoy = diaLima();
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {Array.from({ length: 7 }, (_, i) => sumar(lunes, i)).map((d) => {
        const n = (citas ?? []).filter((c) => diaDe(c.inicio) === d && !LIBRES.includes(c.estado) && (!soloDoctor || c.doctor.id === soloDoctor)).length;
        const activo = d === dia;
        return (
          <button key={d} onClick={() => elegir(d)} aria-pressed={activo} title={`${n} cita${n === 1 ? '' : 's'}`}
            className={cx('relative flex flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 transition-colors md:flex-row md:justify-center md:gap-2 md:py-2',
              activo ? 'text-white' : 'bg-white/70 ring-1 ring-inset ring-line hover:bg-white', d < hoy && !activo && 'opacity-60')}>
            {activo && <motion.span layoutId="dia-agenda" className="absolute inset-0 rounded-2xl bg-brand shadow-[0_8px_18px_-10px_var(--color-brand)]" transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
            <span className={cx('relative text-[11px] font-bold uppercase', !activo && (d === hoy ? 'text-brand' : 'text-muted'))}>{DIAS_CORTOS[diaSemana(d)]}</span>
            <span className="relative text-[15px] font-extrabold leading-none">{Number(d.slice(8))}</span>
            <span className="relative flex h-1.5 items-center gap-0.5">
              {Array.from({ length: Math.min(n, 5) }, (_, k) => (
                <span key={k} className={cx('size-1.5 rounded-full', activo ? 'bg-white' : 'bg-brand/70')} />
              ))}
              {n > 5 && <span className={cx('text-[10px] font-bold leading-none', activo ? 'text-white' : 'text-brand')}>+</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** La hora actual, que se mueve cada 30 s. */
function useAhora() {
  const [m, setM] = useState(() => minutosDe(new Date().toISOString()));
  useEffect(() => { const t = setInterval(() => setM(minutosDe(new Date().toISOString())), 30_000); return () => clearInterval(t); }, []);
  return m;
}

/** Alto de cada hora para que el día entero quepa en el espacio disponible (sin bajar). */
function useAltoHora(horas: number, min: number, max: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(min);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setAlto(Math.max(min, Math.min(max, Math.floor(el.clientHeight / horas))));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [horas, min, max]);
  return [ref, alto] as const;
}

/** Bloqueo dibujado: gris con rayas, su motivo y una X para quitarlo. */
function CajaBloqueo({ b, top, alto }: { b: Bloqueo; top: number; alto: number }) {
  const cliente = useQueryClient();
  const confirmar = useConfirmar();
  const quitar = useMutation({
    mutationFn: () => api(`/bloqueos/${b.id}`, { method: 'DELETE' }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['citas'] }),
  });
  return (
    <div className={cx('group absolute inset-x-1 z-[5] overflow-hidden rounded-lg border border-dashed border-subtle/60 px-2 py-1', RAYAS)}
      style={{ top: top + 1, height: Math.max(alto - 2, 14) }} title={`Bloqueado: ${b.motivo}`}>
      <p className="flex items-center gap-1 truncate text-[11px] font-bold text-muted"><Ban className="size-3 shrink-0" /> {b.motivo || 'Bloqueado'}{b.doctorId === null && ' · toda la clínica'}</p>
      <button onClick={async () => { if (await confirmar({ titulo: 'Quitar bloqueo', mensaje: `Se podrá volver a agendar en ese horario (${b.motivo}).`, textoBoton: 'Quitar', tono: 'aviso' })) quitar.mutate(); }}
        aria-label="Quitar bloqueo" className="absolute right-1 top-1 hidden rounded-full bg-white p-0.5 text-muted shadow hover:text-danger group-hover:block">
        <X className="size-3" />
      </button>
    </div>
  );
}

/** Un ícono según el tratamiento, para reconocer la cita de un vistazo. */
const ICONOS: [RegExp, LucideIcon][] = [
  [/ortodon|bracket|alinead/i, Smile],
  [/limpie|profilax|blanque|destartr/i, Sparkles],
  [/endodon|conducto|pulp/i, Syringe],
  [/extrac|cirug|exodon/i, Scissors],
  [/corona|pr[oó]tesis|implante|puente/i, Crown],
  [/resina|curaci|obtura|sellant/i, Brush],
];
const iconoDe = (motivo: string) => ICONOS.find(([r]) => r.test(motivo))?.[1] ?? Stethoscope;

/** Minutos de un rango [a, b) que se cruzan con alguno de los tramos. */
const cruce = (a: number, b: number, tramos: [number, number][]) => tramos.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

// ───────── Día: una columna por doctor ─────────
function VistaDia({ dia, direccion, doctores, citas, clinica, bloqueos, abrir, agendar }: {
  dia: string; direccion: number; doctores: Doctor[]; citas: Cita[]; clinica?: Sede; bloqueos?: Bloqueo[];
  abrir: (id: number) => void; agendar: (doctorId: number, hora: number) => void;
}) {
  const ahoraMin = useAhora();
  // Solo las horas en que alguien atiende ese día (más las citas que caigan fuera)
  const tramosDia = doctores.flatMap((d) => tramosQueAtiende(turnosDe(d, clinica), dia) ?? []);
  const extremos = citas.flatMap((c) => [minutosDe(c.inicio), minutosDe(c.fin)]);
  const [h0, h1] = tramosDia.length
    ? [Math.floor(Math.min(...tramosDia.map((t) => t[0]), ...extremos) / 60), Math.ceil(Math.max(...tramosDia.map((t) => t[1]), ...extremos) / 60)]
    : rangoDeHoras(clinica, extremos);
  const horas = Array.from({ length: Math.max(1, h1 - h0) }, (_, i) => h0 + i);
  const [cuerpo, ALTO] = useAltoHora(horas.length, 34, 140);
  const INI = h0 * 60, FIN = h0 * 60 + horas.length * 60;
  const y = (m: number) => ((m - INI) / 60) * ALTO;
  const hoy = diaLima();
  const esHoy = dia === hoy;
  const lineaAhora = esHoy && ahoraMin >= INI && ahoraMin <= FIN ? y(ahoraMin) : null;
  const [fantasma, setFantasma] = useState<{ doctorId: number; m: number } | null>(null);
  const columnas = `56px repeat(${doctores.length}, minmax(0, 1fr))`;

  // ¿Se puede agendar 30 min desde m con ese doctor?
  const libreEn = (d: Doctor, m: number) => {
    if (dia < hoy || (esHoy && m < ahoraMin) || m + 30 > FIN) return false;
    const ocupado: [number, number][] = [
      ...citas.filter((c) => c.doctor.id === d.id && !LIBRES.includes(c.estado)).map((c) => [minutosDe(c.inicio), minutosDe(c.fin)] as [number, number]),
      ...tramosSinAtencion(turnosDe(d, clinica), dia, INI, FIN),
      ...bloqueosDelDia(bloqueos, d.id, dia).map((b) => [b.a, b.b] as [number, number]),
    ];
    return cruce(m, m + 30, ocupado) === 0;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Cabecera: cada doctor con lo cargado que está su día */}
      <div className="grid border-b border-line" style={{ gridTemplateColumns: columnas }}>
        <div />
        {doctores.map((d) => {
          const turnos = turnosDe(d, clinica);
          const atiende = tramosQueAtiende(turnos, dia);
          const trabaja = atiende ? atiende.reduce((s, [a, b]) => s + b - a, 0) : 0;
          const suyas = citas.filter((c) => c.doctor.id === d.id && !LIBRES.includes(c.estado));
          const ocupado = atiende ? suyas.reduce((s, c) => s + cruce(minutosDe(c.inicio), minutosDe(c.fin), atiende), 0) : 0;
          const libres = Math.max(0, trabaja - ocupado);
          const carga = trabaja ? Math.min(1, ocupado / trabaja) : 0;
          const noAtiende = atiende !== null && !atiende.length;
          return (
            <div key={d.id} className="flex min-w-0 items-center gap-2.5 border-l border-line px-3 py-2.5 md:px-4">
              <Avatar nombre={d.nombre} color={d.color} tamano={34} />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-semibold">{d.nombre}</p>
                <p className={cx('truncate text-xs', noAtiende ? 'font-semibold text-warn' : 'text-muted')}>
                  {noAtiende ? 'No atiende este día' : `${suyas.length} cita${suyas.length === 1 ? '' : 's'}${trabaja ? ` · ${duracionTexto(libres)} libre${libres === 60 ? '' : 's'}` : ''}`}
                </p>
                {trabaja > 0 && (
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line" title={`${Math.round(carga * 100)}% del día ocupado`}>
                    <motion.span className="block h-full rounded-full" style={{ background: d.color }}
                      initial={{ width: 0 }} animate={{ width: `${carga * 100}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Cuerpo: mide el espacio libre para que el día entre completo */}
      <div className="relative min-h-0 flex-1">
      <div ref={cuerpo} className="absolute inset-0 overflow-y-auto overflow-x-hidden">
        <motion.div key={dia} className="grid" style={{ gridTemplateColumns: columnas, height: ALTO * horas.length }}
          initial={{ opacity: 0, x: direccion * 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
          <div className="relative">
            {horas.map((h) => (
              <div key={h} style={{ height: ALTO }} className="px-2 pt-1 text-right text-[11px] font-semibold tabular-nums text-muted">{String(h).padStart(2, '0')}:00</div>
            ))}
            {lineaAhora !== null && (
              <div className="absolute inset-x-1 z-20 -translate-y-1/2 rounded-full bg-danger py-0.5 text-center text-[10.5px] font-bold text-white shadow-md" style={{ top: lineaAhora }}>
                {hora(new Date().toISOString())}
              </div>
            )}
          </div>
          {doctores.map((d) => {
            const suyas = citas.filter((c) => c.doctor.id === d.id);
            const fan = fantasma?.doctorId === d.id ? fantasma.m : null;
            return (
              <div key={d.id} className={cx('relative border-l border-line', fan !== null && 'cursor-pointer')}
                onMouseMove={(e) => {
                  if ((e.target as HTMLElement).closest('[data-cita],[data-bloqueo]')) { setFantasma(null); return; }
                  const r = e.currentTarget.getBoundingClientRect();
                  const m = INI + Math.floor((((e.clientY - r.top) / ALTO) * 60) / 15) * 15;
                  setFantasma(libreEn(d, m) ? { doctorId: d.id, m } : null);
                }}
                onMouseLeave={() => setFantasma(null)}
                onClick={(e) => { if (fan !== null && !(e.target as HTMLElement).closest('[data-cita],[data-bloqueo]')) agendar(d.id, fan); }}>
                {horas.map((h, i) => (
                  <div key={h} className="pointer-events-none absolute inset-x-0" style={{ top: i * ALTO, height: ALTO }}>
                    {i > 0 && <div className="border-t border-line/80" />}
                    <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-line/50" />
                  </div>
                ))}
                {/* Fuera de su horario */}
                {tramosSinAtencion(turnosDe(d, clinica), dia, INI, FIN).map(([a, b]) => (
                  <div key={a} className={cx('pointer-events-none absolute inset-x-0', RAYAS)} style={{ top: y(a), height: y(b) - y(a) }}>
                    {y(b) - y(a) >= 28 && <span className="absolute left-2 top-1 text-[10px] font-semibold text-subtle">No atiende</span>}
                  </div>
                ))}
                {bloqueosDelDia(bloqueos, d.id, dia).map((b) => {
                  const a = Math.max(b.a, INI), z = Math.min(b.b, FIN);
                  return z > a ? <div key={b.id} data-bloqueo><CajaBloqueo b={b} top={y(a)} alto={y(z) - y(a)} /></div> : null;
                })}
                {lineaAhora !== null && (
                  <>
                    <div className="pointer-events-none absolute inset-x-0 top-0 bg-ink/[0.025]" style={{ height: lineaAhora }} />
                    <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 -translate-y-1/2 bg-danger" style={{ top: lineaAhora }}>
                      <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
                    </div>
                  </>
                )}
                {/* Hueco libre bajo el mouse: clic y se agenda con esa hora y ese doctor */}
                <AnimatePresence>
                  {fan !== null && (
                    <motion.div key="fantasma" initial={{ opacity: 0 }} animate={{ opacity: 1, top: y(fan) + 2 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
                      className="pointer-events-none absolute inset-x-2 z-[6] flex items-center gap-1.5 overflow-hidden rounded-lg border-2 border-dashed border-brand/50 bg-brand-soft/70 px-2 text-xs font-bold text-brand"
                      style={{ height: Math.max(ALTO / 2 - 4, 18) }}>
                      <Plus className="size-3.5 shrink-0" /> <span className="truncate">Agendar {aHora(fan)}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
                {suyas.map((c, i) => (
                  <TarjetaCita key={c.id} c={c} color={d.color} indice={i} ahoraMin={esHoy ? ahoraMin : null}
                    top={y(minutosDe(c.inicio)) + 2} alto={((minutosDe(c.fin) - minutosDe(c.inicio)) / 60) * ALTO - 4} abrir={abrir} />
                ))}
              </div>
            );
          })}
        </motion.div>
      </div>
      </div>
    </div>
  );
}

const aHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const duracionTexto = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

/** Una cita en la vista de día: avatar del paciente, ícono del tratamiento y, si está en consulta, cuánto va. */
function TarjetaCita({ c, color, indice, ahoraMin, top, alto, abrir }: {
  c: Cita; color: string; indice: number; ahoraMin: number | null; top: number; alto: number; abrir: (id: number) => void;
}) {
  const estado = ESTADO_CITA[c.estado];
  const libre = LIBRES.includes(c.estado);
  const ini = minutosDe(c.inicio), fin = minutosDe(c.fin);
  const Icono = iconoDe(c.motivo);
  const nombre = `${c.paciente.nombres} ${c.paciente.apellidos}`;
  const compacta = alto < 44;
  const avance = c.estado === 'en_consulta' && ahoraMin !== null ? Math.max(0, Math.min(1, (ahoraMin - ini) / (fin - ini))) : null;
  return (
    <motion.div data-cita role="button" tabIndex={0} title={`${hora(c.inicio)}–${hora(c.fin)} · ${nombre} · ${c.motivo} · ${estado.texto}`}
      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: libre ? 0.6 : 1, scale: 1 }} transition={{ delay: Math.min(indice * 0.035, 0.3), duration: 0.22 }}
      whileHover={{ y: -1 }}
      onClick={() => abrir(c.id)} onKeyDown={(e) => e.key === 'Enter' && abrir(c.id)}
      className={cx('group absolute inset-x-1.5 z-10 flex cursor-pointer overflow-hidden rounded-xl border-l-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-shadow hover:z-20 hover:shadow-lg',
        FONDO[estado.tono], c.estado === 'reprogramar' && 'ring-2 ring-danger/50', compacta ? 'items-center gap-1.5 px-2' : 'gap-2 py-1.5 pl-2 pr-2')}
      style={{ top, height: Math.max(alto, 18) }}>
      {!compacta && <Avatar nombre={nombre} color={color} tamano={alto >= 64 ? 30 : 24} />}
      <div className="min-w-0 flex-1">
        {compacta ? (
          <p className="truncate text-[12px]">
            <span className="font-semibold tabular-nums text-muted">{hora(c.inicio)}</span>{' '}
            <span className={cx('font-bold', libre && 'line-through')}>{c.paciente.nombres.split(' ')[0]} {c.paciente.apellidos.split(' ')[0]}</span>
            <span className="text-muted"> · {c.motivo}</span>
          </p>
        ) : (
          <>
            <p className={cx('truncate text-[13px] font-bold leading-tight', libre && 'line-through')}>{nombre}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-[11.5px] text-muted">
              <span className="font-semibold tabular-nums">{hora(c.inicio)}–{hora(c.fin)}</span>
              <span className="truncate">· {c.estado === 'reprogramar' && c.solicitud ? `“${c.solicitud}”` : estado.texto}</span>
            </p>
            {alto >= 64 && (
              <p className="mt-1 flex items-center gap-1 truncate text-[11.5px] font-medium text-ink/70">
                <Icono className="size-3.5 shrink-0" /> <span className="truncate">{c.motivo}</span>
                {c.paciente.historiaLista === false && !libre && (
                  <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 rounded-full bg-warn px-1.5 text-[10px] font-bold text-white" title="Aún no tiene historia clínica">
                    <ClipboardX className="size-2.5" /> Sin historia
                  </span>
                )}
              </p>
            )}
          </>
        )}
      </div>
      {!compacta && <span className="shrink-0 self-start"><AccionAtencion cita={c} /></span>}
      {avance !== null && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-brand/15">
          <motion.span className="block h-full bg-brand" initial={{ width: 0 }} animate={{ width: `${avance * 100}%` }} transition={{ duration: 0.8 }} />
        </span>
      )}
      {c.estado === 'en_consulta' && <span className="absolute right-1.5 top-1.5 size-2 animate-ping rounded-full bg-brand" />}
    </motion.div>
  );
}

// ───────── Semana: una columna por día ─────────
function VistaSemana({ lunes, direccion, doctores, citas, clinica, bloqueos, doctorFiltro, abrir, irAlDia }: {
  lunes: string; direccion: number; doctores: Doctor[]; citas: Cita[]; clinica?: Sede; bloqueos?: Bloqueo[]; doctorFiltro: number | null;
  abrir: (id: number) => void; irAlDia: (dia: string) => void;
}) {
  const ahoraMin = useAhora();
  const hoy = diaLima();
  const todos = Array.from({ length: 7 }, (_, i) => sumar(lunes, i));
  // El domingo (o el día que la clínica no abre) solo aparece si tiene citas
  const abre = (d: string) => !clinica?.turnos?.length || clinica.turnos.some((t) => t.dia === diaSemana(d));
  const dias = todos.filter((d) => abre(d) || citas.some((c) => diaDe(c.inicio) === d));
  const [h0, h1] = rangoDeHoras(clinica, citas.flatMap((c) => [minutosDe(c.inicio), minutosDe(c.fin)]));
  const horas = Array.from({ length: Math.max(1, h1 - h0) }, (_, i) => h0 + i);
  const [cuerpo, ALTO_HORA_S] = useAltoHora(horas.length, 30, 110);
  const INI = h0 * 60, FIN = h1 * 60;
  const y = (m: number) => ((m - INI) / 60) * ALTO_HORA_S;
  const doctor = doctores.find((d) => d.id === doctorFiltro);
  const porId = new Map(doctores.map((d) => [d.id, d]));
  const columnas = `52px repeat(${dias.length}, minmax(0, 1fr))`;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-x-auto">
      <div className="flex min-h-0 min-w-[760px] flex-1 flex-col">
        <div className="grid border-b border-line" style={{ gridTemplateColumns: columnas }}>
          <div />
          {dias.map((d) => {
            const n = citas.filter((c) => diaDe(c.inicio) === d && !LIBRES.includes(c.estado)).length;
            return (
              <button key={d} onClick={() => irAlDia(d)} title="Ver el día"
                className={cx('border-l border-line px-2 py-2 text-center transition hover:bg-canvas', d === hoy ? 'bg-brand-soft' : 'bg-white')}>
                <span className={cx('block text-[11px] font-bold uppercase', d === hoy ? 'text-brand' : 'text-muted')}>{DIAS_CORTOS[diaSemana(d)]}</span>
                <span className={cx('mx-auto grid size-8 place-items-center rounded-full text-lg font-extrabold', d === hoy && 'bg-brand text-white')}>{Number(d.slice(8))}</span>
                <span className="block text-[11px] text-muted">{n ? `${n} cita${n === 1 ? '' : 's'}` : 'Libre'}</span>
              </button>
            );
          })}
        </div>

        <div className="relative min-h-0 flex-1">
        <div ref={cuerpo} className="absolute inset-0 overflow-y-auto">
          <motion.div key={lunes} className="grid" style={{ gridTemplateColumns: columnas, height: ALTO_HORA_S * horas.length }}
            initial={{ opacity: 0, x: direccion * 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
            <div className="relative">
              {horas.map((h) => <div key={h} style={{ height: ALTO_HORA_S }} className="px-2 pt-1 text-right text-[11px] font-semibold tabular-nums text-muted">{h}:00</div>)}
            </div>
            {dias.map((d) => {
              const delDia = citas.filter((c) => diaDe(c.inicio) === d);
              const carriles = acomodar(delDia);
              const n = Math.max(1, ...carriles.map((x) => x.total));
              return (
                <div key={d} className={cx('relative border-l border-line', d < hoy && 'bg-ink/[0.015]')}>
                  {horas.slice(1).map((h, i) => <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: (i + 1) * ALTO_HORA_S }} />)}
                  {tramosSinAtencion(doctor ? turnosDe(doctor, clinica) : clinica?.turnos ?? [], d, INI, FIN).map(([a, b]) => (
                    <div key={a} className={cx('pointer-events-none absolute inset-x-0', RAYAS)} style={{ top: y(a), height: y(b) - y(a) }} />
                  ))}
                  {(bloqueos ?? []).filter((b) => b.doctorId === null || !doctorFiltro || b.doctorId === doctorFiltro).flatMap((b) =>
                    bloqueosDelDia([b], b.doctorId ?? 0, d).map((x) => {
                      const a = Math.max(x.a, INI), z = Math.min(x.b, FIN);
                      return z > a ? (
                        <CajaBloqueo key={b.id} top={y(a)} alto={y(z) - y(a)}
                          b={{ ...b, motivo: b.doctorId && !doctorFiltro ? `${b.motivo} · ${porId.get(b.doctorId)?.nombre ?? ''}` : b.motivo }} />
                      ) : null;
                    }))}
                  {d === hoy && ahoraMin > INI && ahoraMin < FIN && (
                    <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-danger" style={{ top: y(ahoraMin) }}>
                      <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
                    </div>
                  )}
                  {carriles.map(({ c, carril }, i) => {
                    const ini = minutosDe(c.inicio), fin = minutosDe(c.fin);
                    const doc = porId.get(c.doctor.id);
                    const estado = ESTADO_CITA[c.estado];
                    const libre = LIBRES.includes(c.estado);
                    const ancho = 100 / n;
                    const alto = Math.max(((fin - ini) / 60) * ALTO_HORA_S - 2, 16);
                    const Icono = iconoDe(c.motivo);
                    return (
                      <motion.button key={c.id} onClick={() => abrir(c.id)} title={`${hora(c.inicio)}–${hora(c.fin)} · ${c.paciente.nombres} ${c.paciente.apellidos} · ${c.motivo} · ${estado.texto}`}
                        initial={{ opacity: 0, y: 4 }} animate={{ opacity: libre ? 0.5 : 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.25) }}
                        className={cx('absolute z-10 overflow-hidden rounded-lg border-l-[3px] bg-white px-1.5 py-0.5 text-left shadow-sm ring-1 ring-line transition-shadow hover:z-20 hover:shadow-md',
                          c.estado === 'reprogramar' && 'ring-2 ring-danger/60')}
                        style={{ top: y(ini) + 1, height: alto, left: `calc(${carril * ancho}% + 2px)`, width: `calc(${ancho}% - 4px)`, borderLeftColor: doc?.color ?? 'var(--color-brand)' }}>
                        <p className="flex items-center gap-1 truncate text-[10.5px] font-semibold text-muted">
                          <span className={cx('inline-block size-1.5 shrink-0 rounded-full', PUNTO[estado.tono])} />
                          <span className="tabular-nums">{hora(c.inicio)}</span>
                          {alto < 30 && <span className={cx('truncate font-bold text-ink', libre && 'line-through')}>{c.paciente.nombres.split(' ')[0]}</span>}
                        </p>
                        {alto >= 30 && <p className={cx('truncate text-[12px] font-bold leading-tight', libre && 'line-through')}>{c.paciente.nombres.split(' ')[0]} {c.paciente.apellidos.split(' ')[0]}</p>}
                        {alto >= 46 && <p className="flex items-center gap-1 truncate text-[10.5px] text-muted"><Icono className="size-3 shrink-0" /><span className="truncate">{c.motivo}</span></p>}
                      </motion.button>
                    );
                  })}
                </div>
              );
            })}
          </motion.div>
        </div>
        </div>
      </div>
    </div>
  );
}

/** Reparte en carriles las citas que se cruzan (de distintos doctores a la misma hora). */
function acomodar(citas: Cita[]) {
  const orden = [...citas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const res: { c: Cita; carril: number; total: number }[] = [];
  let grupo: typeof res = [];
  let finGrupo = '';
  const cerrar = () => { const t = Math.max(...grupo.map((g) => g.carril)) + 1; grupo.forEach((g) => { g.total = t; }); res.push(...grupo); grupo = []; };
  for (const c of orden) {
    if (grupo.length && c.inicio >= finGrupo) cerrar();
    const libres = new Set(grupo.filter((g) => g.c.fin > c.inicio).map((g) => g.carril));
    let carril = 0;
    while (libres.has(carril)) carril++;
    grupo.push({ c, carril, total: 1 });
    if (c.fin > finGrupo) finGrupo = c.fin;
  }
  if (grupo.length) cerrar();
  return res;
}
