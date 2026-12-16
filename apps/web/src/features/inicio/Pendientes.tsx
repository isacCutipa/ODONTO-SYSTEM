import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Cake, CalendarClock, CalendarX, CheckCircle2, CircleDollarSign, MessageCircle, RefreshCw, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { consultas } from '../../lib/consultas';
import { diaDe, enlaceWhatsApp, haceCuanto } from '../../lib/exportar';
import { cx, diaLima, hora, mediodia, soles } from '../../lib/formato';
import type { Pendientes as Datos } from '../../lib/tipos';

const fDia = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short' });
/** "hoy 10:00", "mañana 9:30", "lun 15 dic. 10:00" */
function cuando(iso: string) {
  const d = diaDe(iso);
  const dia = d === diaLima() ? 'hoy' : d === diaLima(1) ? 'mañana' : fDia.format(new Date(iso));
  return `${dia} ${hora(iso)}`;
}

/** "Lo que toca hoy": cada tarjeta es algo que alguien tiene que hacer, con su botón para hacerlo. */
export function Pendientes({ esDoctor, clinica }: { esDoctor: boolean; clinica: string }) {
  const { data: d } = useQuery(consultas.pendientes());
  if (!d) return null;
  const tarjetas = armar(d, esDoctor, clinica);
  if (!tarjetas.length) {
    return (
      <div className="flex items-center gap-3 rounded-3xl bg-ok-soft px-5 py-4 text-ok">
        <CheckCircle2 className="size-6 shrink-0" />
        <div><p className="font-bold">Todo al día</p><p className="text-sm opacity-80">No hay citas por confirmar, cobros ni pacientes por llamar.</p></div>
      </div>
    );
  }
  return (
    <section>
      <h2 className="mb-3 text-[17px] font-bold">Lo que toca hoy</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {tarjetas.map((t, k) => (
          <motion.div key={t.clave} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }}
            className="flex flex-col rounded-3xl vidrio p-4">
            <header className="mb-3 flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl" style={{ background: `${t.color}17`, color: t.color }}>{t.icono}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold leading-tight">{t.titulo}</p>
                <p className="text-xs text-muted">{t.ayuda}</p>
              </div>
              <span className="grid min-w-8 place-items-center rounded-full px-2 py-1 text-sm font-extrabold text-white" style={{ background: t.color }}>{t.cuenta}</span>
            </header>
            <ul className="flex-1 divide-y divide-line/70">{t.filas}</ul>
            <Link to={t.a} className="mt-3 inline-flex items-center gap-1 self-start rounded-full px-3 py-1.5 text-[13px] font-semibold transition hover:bg-white" style={{ color: t.color }}>
              {t.accion} <ArrowRight className="size-4" />
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Fila({ a, titulo, detalle, derecha }: { a: string; titulo: ReactNode; detalle?: ReactNode; derecha?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-2">
      <Link to={a} className="min-w-0 flex-1 hover:text-brand">
        <p className="truncate text-[13px] font-semibold">{titulo}</p>
        {detalle && <p className="truncate text-xs text-muted">{detalle}</p>}
      </Link>
      {derecha}
    </li>
  );
}
function BotonWa({ telefono, texto }: { telefono: string | null; texto: string }) {
  const url = enlaceWhatsApp(telefono, texto);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Escribir por WhatsApp"
      className="grid size-8 shrink-0 place-items-center rounded-full bg-wa/10 text-wa transition hover:bg-wa hover:text-white"><MessageCircle className="size-4" /></a>
  );
}
const mas = (n: number, mostrados: number) => (n > mostrados ? <li className="pt-2 text-xs text-muted">y {n - mostrados} más…</li> : null);
const agenda = (iso: string, id: number) => `/agenda?fecha=${diaDe(iso)}&cita=${id}`;

function armar(d: Datos, esDoctor: boolean, clinica: string) {
  const t: { clave: string; titulo: string; ayuda: string; color: string; icono: ReactNode; cuenta: number; filas: ReactNode; a: string; accion: string }[] = [];

  if (d.cajaSinCerrar.length && !esDoctor) {
    t.push({
      clave: 'caja', titulo: 'Caja sin cerrar', ayuda: 'Cuenta el efectivo y cierra el día', color: '#d93636', icono: <Wallet className="size-5" />,
      cuenta: d.cajaSinCerrar.length, a: '/caja', accion: 'Ir a cerrar la caja',
      filas: d.cajaSinCerrar.map((c) => (
        <Fila key={c.fecha} a={`/caja?cerrar=${c.fecha}`} titulo={mayus(fDia.format(new Date(mediodia(c.fecha))))} detalle={`${c.movimientos} movimiento${c.movimientos === 1 ? '' : 's'} sin cuadrar`} />
      )),
    });
  }
  if (d.pidenOtraFecha.length) {
    t.push({
      clave: 'piden', titulo: 'Piden otra fecha', ayuda: 'Lo pidieron desde su enlace', color: '#c0469a', icono: <RefreshCw className="size-5" />,
      cuenta: d.pidenOtraFecha.length, a: agenda(d.pidenOtraFecha[0].inicio, d.pidenOtraFecha[0].id), accion: 'Reprogramar en la agenda',
      filas: <>{d.pidenOtraFecha.slice(0, 4).map((c) => (
        <Fila key={c.id} a={agenda(c.inicio, c.id)} titulo={c.nombre} detalle={c.solicitud ? `“${c.solicitud}”` : `Tenía ${cuando(c.inicio)}`}
          derecha={<BotonWa telefono={c.telefono} texto={`Hola ${c.nombre.split(' ')[0]}, te escribimos de ${clinica} por tu cita. ¿Qué día y hora te queda mejor?`} />} />
      ))}{mas(d.pidenOtraFecha.length, 4)}</>,
    });
  }
  if (d.porConfirmar.length) {
    const sinAviso = d.porConfirmar.filter((c) => !c.enviado).length;
    t.push({
      clave: 'confirmar', titulo: 'Citas por confirmar', ayuda: sinAviso ? `${sinAviso} aún sin recordatorio` : 'Ya se les envió el recordatorio',
      color: '#b45309', icono: <CalendarClock className="size-5" />, cuenta: d.porConfirmar.length, a: '/recordatorios', accion: 'Enviar recordatorios',
      filas: <>{d.porConfirmar.slice(0, 4).map((c) => (
        <Fila key={c.id} a={agenda(c.inicio, c.id)} titulo={c.nombre} detalle={`${cuando(c.inicio)} · ${c.doctor}${c.enviado ? ' · avisado' : ''}`} />
      ))}{mas(d.porConfirmar.length, 4)}</>,
    });
  }
  if (d.cobrarHoy.length) {
    t.push({
      clave: 'cobrar', titulo: 'Deben y vienen hoy', ayuda: 'Aprovecha su visita para cobrar', color: '#d93636', icono: <CircleDollarSign className="size-5" />,
      cuenta: d.cobrarHoy.length, a: '/reportes?ver=cobrar', accion: 'Ver todo lo por cobrar',
      filas: <>{d.cobrarHoy.slice(0, 4).map((p) => (
        <Fila key={p.id} a={`/pacientes/${p.id}?pestana=cuenta`} titulo={p.nombre} detalle={`Viene a las ${hora(p.inicio)}`}
          derecha={<span className="shrink-0 text-[13px] font-extrabold text-danger">{soles(p.saldo)}</span>} />
      ))}{mas(d.cobrarHoy.length, 4)}</>,
    });
  }
  if (d.sinCita.total) {
    t.push({
      clave: 'sincita', titulo: 'Tratamiento sin cita', ayuda: 'Tienen pendientes y nada agendado', color: '#4a6cd8', icono: <CalendarX className="size-5" />,
      cuenta: d.sinCita.total, a: '/pacientes?segmento=sin_cita', accion: 'Escribirles a todos',
      filas: <>{d.sinCita.lista.slice(0, 4).map((p) => (
        <Fila key={p.id} a={`/pacientes/${p.id}`} titulo={p.nombre}
          detalle={`${p.pendientes} por hacer${p.ultimaVisita ? ` · vino ${haceCuanto(p.ultimaVisita)}` : ''}`}
          derecha={<BotonWa telefono={p.telefono} texto={`Hola ${p.nombre.split(' ')[0]}, te saludamos de ${clinica}. Para continuar con tu tratamiento te toca tu siguiente sesión. ¿Qué día te queda mejor?`} />} />
      ))}{mas(d.sinCita.total, 4)}</>,
    });
  }
  if (d.cumpleanos.length) {
    t.push({
      clave: 'cumple', titulo: 'Cumplen años hoy', ayuda: 'Un saludo los hace sentir importantes', color: '#c0469a', icono: <Cake className="size-5" />,
      cuenta: d.cumpleanos.length, a: '/pacientes?segmento=cumple', accion: 'Cumpleaños del mes',
      filas: <>{d.cumpleanos.slice(0, 4).map((p) => (
        <Fila key={p.id} a={`/pacientes/${p.id}`} titulo={p.nombre} detalle={`Cumple ${p.edad} años`}
          derecha={<BotonWa telefono={p.telefono} texto={`¡Feliz cumpleaños, ${p.nombre.split(' ')[0]}! Todo el equipo de ${clinica} te desea un excelente día.`} />} />
      ))}{mas(d.cumpleanos.length, 4)}</>,
    });
  }
  return t;
}
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cuando hoy no hay citas: las próximas, para que el Inicio no quede vacío. */
export function Proximas() {
  const { data } = useQuery(consultas.pendientes());
  if (!data?.proximas.length) return <p className="py-10 text-center text-sm text-muted">No hay citas para hoy ni próximas.</p>;
  return (
    <div>
      <p className="mb-3 text-sm text-muted">Hoy no hay citas. Estas son las próximas:</p>
      <ul className="divide-y divide-line">
        {data.proximas.map((c) => (
          <li key={c.id}>
            <Link to={agenda(c.inicio, c.id)} className="flex items-center gap-3 py-2.5 hover:text-brand">
              <span className="w-28 shrink-0 text-[13px] font-semibold capitalize">{cuando(c.inicio)}</span>
              <span className={cx('h-8 w-1 shrink-0 rounded-full')} style={{ background: c.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{c.nombre}</span>
                <span className="block truncate text-xs text-muted">{c.motivo} · {c.doctor}</span>
              </span>
              <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', c.estado === 'confirmada' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
                {c.estado === 'confirmada' ? 'Confirmada' : c.estado === 'reprogramar' ? 'Pide otra fecha' : 'Por confirmar'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
