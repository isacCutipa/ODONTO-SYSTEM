import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BellRing, CalendarCheck2, CalendarPlus, CheckCircle2, ChevronRight, Clock, Coffee, TrendingDown, TrendingUp,
  UserPlus, Users, Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AccionAtencion } from '../components/AccionAtencion';
import { BuscadorRapido } from '../components/BuscadorRapido';
import { Pagina } from '../components/Layout';
import { LineaDelDia } from '../components/LineaDelDia';
import { Simbolo } from '../components/Logo';
import { NuevaCita } from '../components/NuevaCita';
import { Avatar, Cargando, CifraAnimada, Tarjeta } from '../components/ui';
import { Pendientes, Proximas } from '../features/inicio/Pendientes';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { LIBRES } from '../lib/citas';
import { cx, fechaLarga, hora, soles } from '../lib/formato';
import type { Cita, Resumen } from '../lib/tipos';
import { NuevoPaciente } from './Pacientes';

/** "Buenos días" / "Buenas tardes" / "Buenas noches", con la hora de Lima. */
function saludo() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }).format(new Date()));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

/** Minutos que faltan (negativo: ya pasó), refrescado cada 30 s. */
function useAhora() {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return ahora;
}

export function Inicio() {
  const { usuario } = useAuth();
  const resumen = useQuery(consultas.resumen());
  const citas = useQuery(consultas.citasHoy());
  const doctores = useQuery(consultas.doctores());
  const clinica = useQuery(consultas.clinica());
  const [creando, setCreando] = useState<{ dni?: string } | null>(null);
  const [agendando, setAgendando] = useState(false);
  const ahora = useAhora();
  const r = resumen.data;
  const esDoctor = usuario!.rol === 'doctor';

  // Las citas que importan para el saludo: las mías si soy doctor, todas si soy recepción o administración
  const delDia = (citas.data ?? []).filter((c) => !LIBRES.includes(c.estado) && (!esDoctor || c.doctor.id === usuario!.id));
  const atendidas = delDia.filter((c) => c.estado === 'atendida').length;
  const enConsulta = delDia.find((c) => c.estado === 'en_consulta');
  const siguiente = enConsulta ?? delDia
    .filter((c) => c.estado !== 'atendida' && Date.parse(c.fin) > ahora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  const quedan = delDia.filter((c) => c.estado !== 'atendida' && Date.parse(c.fin) > ahora).length;

  const nombre = usuario!.nombre.replace(/^Dra?\.\s*/, '').split(' ')[0];
  const resumenTexto = !citas.data ? 'Cargando tu día…'
    : !delDia.length ? (esDoctor ? 'Hoy no tienes pacientes agendados.' : 'Hoy no hay citas agendadas.')
    : quedan === 0 ? (atendidas === delDia.length ? `¡Día completo! ${atendidas} paciente${atendidas === 1 ? '' : 's'} atendido${atendidas === 1 ? '' : 's'}.` : `Ya pasaron todas las citas de hoy: ${atendidas} de ${delDia.length} atendidas.`)
    : `${esDoctor ? 'Tienes' : 'Hay'} ${delDia.length} cita${delDia.length === 1 ? '' : 's'} hoy · ${quedan} por atender`;

  return (
    <Pagina titulo={`Hola, ${usuario!.nombre}`} encabezado={false}>
      {/* ── Portada: saludo, resumen del día y el siguiente paciente ── */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-brand-dark via-brand to-brand-claro p-6 text-white shadow-[0_30px_60px_-34px_var(--color-brand)] md:p-8">
        <Fondo />
        <div className="relative grid items-center gap-6 lg:grid-cols-[1fr_minmax(320px,420px)]">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white/75 first-letter:uppercase">{fechaLarga(new Date())}</p>
            <h1 aria-hidden className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.035em] md:text-[40px]">
              {saludo()}, {nombre}
            </h1>
            <p className="mt-2 text-[15px] text-white/85">{resumenTexto}</p>
            {delDia.length > 0 && <BarraDelDia atendidas={atendidas} total={delDia.length} />}
            <div className={cx('mt-6 grid max-w-2xl grid-cols-2 gap-2.5 md:gap-3', esDoctor ? 'sm:grid-cols-3' : 'sm:grid-cols-4')}>
              <AccionRapida icono={<CalendarPlus />} pista="Agendar a alguien" tono="bg-brand text-white" onClick={() => setAgendando(true)}>Nueva cita</AccionRapida>
              <AccionRapida icono={<UserPlus />} pista="Registrar ficha" tono="bg-emerald-500 text-white" onClick={() => setCreando({})}>Nuevo paciente</AccionRapida>
              {!esDoctor && <AccionRapida icono={<Wallet />} pista="Cobrar y cerrar" tono="bg-amber-500 text-white" a="/caja">Caja</AccionRapida>}
              <AccionRapida icono={<CalendarCheck2 />} pista="Ver el día" tono="bg-violet-500 text-white" a="/agenda">Agenda</AccionRapida>
            </div>
          </div>
          <SiguientePaciente cita={siguiente} ahora={ahora} cargando={citas.isLoading} />
        </div>
      </motion.section>

      <BuscadorRapido alCrear={(dni) => setCreando({ dni })} />

      <Indicadores r={r} esDoctor={esDoctor} />

      <Pendientes esDoctor={esDoctor} clinica={clinica.data?.nombre ?? 'la clínica'} />

      <Tarjeta titulo={citas.data?.length === 0 ? 'Próximas citas' : 'Línea del día'} accion={
        <Link to="/agenda" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand">
          Ver agenda <ChevronRight className="size-4" />
        </Link>
      }>
        {citas.isLoading || doctores.isLoading ? <Cargando />
          : !citas.data?.length ? <Proximas />
          : <LineaDelDia citas={citas.data} doctores={doctores.data ?? []} />}
      </Tarjeta>

      {creando && <NuevoPaciente dniInicial={creando.dni} cerrar={() => setCreando(null)} />}
      {agendando && <NuevaCita cerrar={() => setAgendando(false)} />}
    </Pagina>
  );
}

/** Formas suaves y el logo de la clínica, de fondo en la portada. */
function Fondo() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <motion.span animate={{ x: [0, 20, 0], y: [0, -14, 0] }} transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -right-24 -top-28 size-80 rounded-full bg-white/10 blur-2xl" />
      <motion.span animate={{ x: [0, -16, 0], y: [0, 12, 0] }} transition={{ duration: 19, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-32 left-1/3 size-96 rounded-full bg-brand-dark/50 blur-3xl" />
      <span className="absolute -bottom-6 right-[38%] hidden opacity-[0.06] lg:block"><Simbolo tamano={170} invertido /></span>
    </div>
  );
}

/** Avance del día: una barra con un tramo por cita. */
function BarraDelDia({ atendidas, total }: { atendidas: number; total: number }) {
  return (
    <div className="mt-4 max-w-md">
      <div className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <motion.span key={i} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.2 + i * 0.04 }}
            className={cx('h-1.5 flex-1 origin-left rounded-full', i < atendidas ? 'bg-white' : 'bg-white/25')} />
        ))}
      </div>
      <p className="mt-1.5 text-xs font-semibold text-white/75">{atendidas} de {total} atendidas</p>
    </div>
  );
}

function AccionRapida({ icono, children, pista, tono, onClick, a }: {
  icono: ReactNode; children: ReactNode; pista: string; tono: string; onClick?: () => void; a?: string;
}) {
  const cuerpo = (
    <>
      <span className={cx('grid size-11 shrink-0 place-items-center rounded-2xl shadow-sm transition-transform group-hover:scale-110 [&>svg]:size-[22px]', tono)}>{icono}</span>
      <span className="min-w-0 text-left">
        <span className="block truncate text-[15px] font-bold leading-tight text-ink">{children}</span>
        <span className="block truncate text-xs text-muted">{pista}</span>
      </span>
    </>
  );
  const clase = 'group flex flex-col items-start gap-2.5 rounded-[20px] bg-white p-3.5 md:p-4 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.45)] ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-[0_20px_36px_-16px_rgba(0,0,0,0.55)]';
  return a ? <Link to={a} className={clase}>{cuerpo}</Link>
    : <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={onClick} className={clase}>{cuerpo}</motion.button>;
}

/** El paciente que sigue (o el que está en consulta), con cuánto falta y el botón para atenderlo. */
function SiguientePaciente({ cita, ahora, cargando }: { cita?: Cita; ahora: number; cargando: boolean }) {
  if (cargando) return <div className="h-[168px] animate-pulse rounded-3xl bg-white/15" />;
  if (!cita) {
    return (
      <div className="flex items-center gap-4 rounded-3xl bg-white/12 p-5 ring-1 ring-inset ring-white/20 backdrop-blur-md">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20"><Coffee className="size-6" /></span>
        <div>
          <p className="font-semibold">No hay más pacientes por ahora</p>
          <p className="text-sm text-white/75">Aprovecha para enviar recordatorios o revisar pendientes.</p>
        </div>
      </div>
    );
  }
  const min = Math.round((Date.parse(cita.inicio) - ahora) / 60_000);
  const enConsulta = cita.estado === 'en_consulta';
  const cuando = enConsulta ? 'En consulta ahora'
    : min > 59 ? `En ${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim()
    : min > 0 ? `En ${min} min` : min > -10 ? 'Ya debería estar aquí' : `Retrasada ${-min} min`;
  return (
    <motion.div key={cita.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15 }}
      className="rounded-3xl bg-white p-5 text-ink shadow-[0_24px_50px_-28px_rgba(10,15,40,0.6)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{enConsulta ? 'Atendiendo' : 'Siguiente paciente'}</span>
        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
          enConsulta ? 'bg-brand-soft text-brand' : min <= 0 ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok')}>
          {enConsulta ? <span className="size-1.5 animate-pulse rounded-full bg-current" /> : <Clock className="size-3.5" />} {cuando}
        </span>
      </div>
      <Link to={`/pacientes/${cita.paciente.id}`} className="group flex items-center gap-3">
        <Avatar nombre={`${cita.paciente.nombres} ${cita.paciente.apellidos}`} color={cita.doctor.color} tamano={46} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-bold group-hover:text-brand">{cita.paciente.nombres} {cita.paciente.apellidos}</p>
          <p className="truncate text-sm text-muted">{hora(cita.inicio)} – {hora(cita.fin)} · {cita.motivo}</p>
        </div>
      </Link>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <span className="size-2 shrink-0 rounded-full" style={{ background: cita.doctor.color }} /><span className="truncate">{cita.doctor.nombre}</span>
        </span>
        <span className="flex items-center gap-2">
          <AccionAtencion cita={cita} />
          <Link to={`/pacientes/${cita.paciente.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">Ficha <ArrowRight className="size-3.5" /></Link>
        </span>
      </div>
    </motion.div>
  );
}

// ── Indicadores ──
function Indicadores({ r, esDoctor }: { r?: Resumen; esDoctor: boolean }) {
  const ayer = r?.ingresosSemana.at(-2)?.monto ?? 0;
  const cambio = r && ayer > 0 ? Math.round(((r.ingresosHoy - ayer) / ayer) * 100) : null;
  const nuevosCambio = r ? r.pacientesNuevosMes - r.pacientesNuevosMesAnterior : 0;
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
      <Cifra icono={<CalendarCheck2 className="size-5" />} etiqueta="Citas de hoy" valor={r ? <CifraAnimada valor={r.citasHoy.total} /> : '—'} n={0}
        extra={r && <Anillo valor={r.citasHoy.atendidas} total={r.citasHoy.total} />}
        detalle={r && (r.citasHoy.pendientes ? <span className="text-warn">{r.citasHoy.pendientes} por confirmar</span> : <span className="text-ok">Todas confirmadas</span>)} />
      <Cifra icono={<Wallet className="size-5" />} etiqueta="Ingresos de hoy" valor={r ? <CifraAnimada valor={r.ingresosHoy} formato={soles} /> : '—'} n={1} a={esDoctor ? undefined : '/caja'}
        extra={r && <Chispa valores={r.ingresosSemana.map((d) => d.monto)} />}
        detalle={cambio === null ? <span className="text-muted">Últimos 7 días</span>
          : <Variacion n={cambio} texto="vs ayer" />} />
      <Cifra icono={<Users className="size-5" />} etiqueta="Pacientes nuevos del mes" valor={r ? <CifraAnimada valor={r.pacientesNuevosMes} /> : '—'} n={2} a="/pacientes?segmento=nuevos"
        detalle={r && (r.pacientesNuevosMesAnterior || nuevosCambio
          ? <span className={nuevosCambio >= 0 ? 'text-ok' : 'text-danger'}>{nuevosCambio >= 0 ? '+' : ''}{nuevosCambio} vs el mes pasado</span>
          : <span className="text-muted">Este mes</span>)} />
      <Cifra icono={<BellRing className="size-5" />} etiqueta="Recordatorios por enviar" valor={r ? <CifraAnimada valor={r.recordatoriosPorEnviar} /> : '—'} n={3} a="/recordatorios"
        tono={r?.recordatoriosPorEnviar ? 'warn' : 'ok'}
        detalle={r && (r.recordatoriosPorEnviar
          ? <span className="text-warn">Citas de mañana sin aviso</span>
          : <span className="inline-flex items-center gap-1 text-ok"><CheckCircle2 className="size-3.5" /> Todos avisados</span>)} />
    </div>
  );
}

function Cifra({ icono, etiqueta, valor, detalle, extra, a, n = 0, tono = 'brand' }: {
  icono: ReactNode; etiqueta: string; valor: ReactNode; n?: number; detalle?: ReactNode; extra?: ReactNode; a?: string; tono?: 'brand' | 'warn' | 'ok';
}) {
  const fondo = { brand: 'bg-brand-soft text-brand', warn: 'bg-warn-soft text-warn', ok: 'bg-ok-soft text-ok' }[tono];
  const cuerpo = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className={cx('grid size-10 place-items-center rounded-2xl', fondo)}>{icono}</span>
        {extra}
      </div>
      <p className="mt-3 text-[13px] font-medium text-muted">{etiqueta}</p>
      <p className="whitespace-nowrap text-[clamp(22px,5.6vw,30px)] font-bold tabular-nums leading-tight tracking-[-0.03em]">{valor}</p>
      {detalle && <p className="mt-1 text-xs font-semibold">{detalle}</p>}
    </>
  );
  const clase = 'aparecer group relative min-w-0 rounded-3xl vidrio px-4 py-4 transition md:px-5 md:py-5';
  const retraso = { animationDelay: `${120 + n * 60}ms` };
  return a ? <Link to={a} style={retraso} className={cx(clase, 'hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_18px_40px_-28px_rgba(20,30,80,0.5)]')}>{cuerpo}</Link> : <div style={retraso} className={clase}>{cuerpo}</div>;
}

function Variacion({ n, texto }: { n: number; texto: string }) {
  const Icono = n >= 0 ? TrendingUp : TrendingDown;
  return <span className={cx('inline-flex items-center gap-1', n >= 0 ? 'text-ok' : 'text-danger')}><Icono className="size-3.5" />{n > 0 ? '+' : ''}{n}% {texto}</span>;
}

/** Anillo de avance: atendidas sobre el total. */
function Anillo({ valor, total }: { valor: number; total: number }) {
  const R = 16, C = 2 * Math.PI * R, p = total ? valor / total : 0;
  return (
    <span className="relative grid size-11 place-items-center" title={`${valor} de ${total} atendidas`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
        <circle cx="20" cy="20" r={R} fill="none" stroke="var(--color-line)" strokeWidth="4" />
        <motion.circle cx="20" cy="20" r={R} fill="none" stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round"
          strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - p) }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      </svg>
      <span className="text-[10px] font-bold">{Math.round(p * 100)}%</span>
    </span>
  );
}

/** Mini gráfica de los últimos 7 días. */
function Chispa({ valores }: { valores: number[] }) {
  const max = Math.max(...valores, 1);
  const W = 76, H = 30;
  const puntos = valores.map((v, i) => [(i / (valores.length - 1)) * W, H - 3 - (v / max) * (H - 6)]);
  const linea = puntos.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-label="Ingresos de los últimos 7 días" className="overflow-visible">
      <path d={`${linea} L${W},${H} L0,${H} Z`} fill="var(--color-brand)" opacity={0.12} />
      <motion.path d={linea} fill="none" stroke="var(--color-brand)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
      <circle cx={puntos.at(-1)![0]} cy={puntos.at(-1)![1]} r={3} fill="var(--color-brand)" />
    </svg>
  );
}
