import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck, CalendarDays, CalendarX, CircleDollarSign, Clock, Download, HeartPulse, MessageCircle, Receipt,
  Repeat, Stethoscope, TrendingUp, UserPlus, Users, Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SelectorFecha } from '../components/Calendario';
import { Pagina } from '../components/Layout';
import { Aviso, Boton, Cargando, Tarjeta } from '../components/ui';
import { COLOR_METODO } from '../features/caja/GraficosCaja';
import { EnviarMensajes } from '../features/pacientes/EnviarMensajes';
import { Apilada, Barras, BarrasH, Cifra, Dona, type Barra } from '../features/reportes/Graficos';
import type { ApiError } from '../lib/api';
import { NOMBRE_METODO } from '../lib/atenciones';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { descargarCsv, diaDe, enlaceWhatsApp, fechaBreve, fechaCita } from '../lib/exportar';
import { cx, diaLima, mediodia, soles } from '../lib/formato';
import type { PorCobrar, Reporte } from '../lib/tipos';

type Vista = 'ingresos' | 'tratamientos' | 'pacientes' | 'agenda' | 'cobrar';
const VISTAS: { id: Vista; texto: string; icono: typeof Wallet }[] = [
  { id: 'ingresos', texto: 'Ingresos', icono: Wallet },
  { id: 'tratamientos', texto: 'Tratamientos', icono: Stethoscope },
  { id: 'pacientes', texto: 'Pacientes', icono: Users },
  { id: 'agenda', texto: 'Agenda', icono: CalendarDays },
  { id: 'cobrar', texto: 'Por cobrar', icono: CircleDollarSign },
];

const TZ = 'America/Lima';
const fCorto = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const fDia = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const fMes = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, month: 'short' });
const fMesAnio = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, month: 'long', year: 'numeric' });
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const corto = (dia: string) => fCorto.format(new Date(mediodia(dia)));
const numero = (n: number) => new Intl.NumberFormat('es-PE').format(n);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

function inicioMes(dia: string, atras = 0) {
  const [a, m] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 - atras, 1)).toISOString().slice(0, 10);
}
const finMes = (dia: string) => { const [a, m] = dia.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const COLOR_ESTADO: Record<string, [string, string]> = {
  atendida: ['Atendidas', '#15803d'], confirmada: ['Confirmadas', '#4a6cd8'], pendiente: ['Por confirmar', '#f59e0b'],
  en_consulta: ['En consulta', '#7c8fe6'], reprogramar: ['Piden otra fecha', '#c0469a'], no_asistio: ['No asistieron', '#5b6478'], cancelada: ['Canceladas', '#d93636'],
};
const COLORES = ['#4a6cd8', '#f47c5b', '#15803d', '#f59e0b', '#742284', '#00b6c9', '#c0469a', '#5b6478'];

export function Reportes() {
  const { usuario } = useAuth();
  const [params, setParams] = useSearchParams();
  const soloCobrar = usuario?.rol === 'recepcion';
  const pedida = params.get('ver') as Vista | null;
  const vista: Vista = soloCobrar ? 'cobrar' : pedida && VISTAS.some((v) => v.id === pedida) ? pedida : 'ingresos';
  const hoy = diaLima();
  const desde = params.get('desde') ?? inicioMes(hoy);
  const hasta = params.get('hasta') ?? hoy;
  const doctorId = Number(params.get('doctor')) || null;
  const cambiar = (c: Record<string, string | null>) => setParams((a) => {
    const p = new URLSearchParams(a);
    for (const [k, v] of Object.entries(c)) { if (v) p.set(k, v); else p.delete(k); }
    return p;
  }, { replace: true });

  const reporte = useQuery({ ...consultas.reporte(desde, hasta, doctorId), enabled: !soloCobrar && vista !== 'cobrar' });
  const cobrar = useQuery({ ...consultas.porCobrar(), enabled: vista === 'cobrar' });
  const doctores = useQuery({ ...consultas.doctores(), enabled: !soloCobrar });
  const r = reporte.data;

  const atajos = [
    { texto: 'Este mes', desde: inicioMes(hoy), hasta: hoy },
    { texto: 'Mes pasado', desde: inicioMes(hoy, 1), hasta: finMes(inicioMes(hoy, 1)) },
    { texto: 'Últimos 3 meses', desde: inicioMes(hoy, 2), hasta: hoy },
    { texto: 'Este año', desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy },
    { texto: 'Año pasado', desde: `${Number(hoy.slice(0, 4)) - 1}-01-01`, hasta: `${Number(hoy.slice(0, 4)) - 1}-12-31` },
  ];
  const nombreDoctor = doctores.data?.find((d) => d.id === doctorId)?.nombre;

  const exportar = () => {
    if (vista === 'cobrar' && cobrar.data) return exportarCobrar(cobrar.data);
    if (r) exportarReporte(vista, r, nombreDoctor);
  };

  return (
    <Pagina titulo="Reportes"
      subtitulo={vista === 'cobrar' ? 'Quién debe, cuánto y desde cuándo' : `Del ${corto(desde)} al ${corto(hasta)}${nombreDoctor ? ` · ${nombreDoctor}` : ''}`}
      acciones={<Boton variante="secundario" onClick={exportar} disabled={vista === 'cobrar' ? !cobrar.data : !r}><Download className="size-4" /> Exportar a Excel</Boton>}>

      {!soloCobrar && (
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <div role="tablist" className="flex w-max gap-1 rounded-2xl bg-white p-1 ring-1 ring-line">
            {VISTAS.map((v) => (
              <button key={v.id} role="tab" aria-selected={vista === v.id} onClick={() => cambiar({ ver: v.id === 'ingresos' ? null : v.id })}
                className={cx('relative flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold transition', vista === v.id ? 'text-white' : 'text-muted hover:text-ink')}>
                {vista === v.id && <motion.span layoutId="reporte-activo" className="absolute inset-0 rounded-xl bg-brand" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                <v.icono className="relative size-4" /><span className="relative">{v.texto}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {vista !== 'cobrar' && (
        <Tarjeta className="!py-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Desde</span>
              <SelectorFecha valor={desde} alinear="izquierda" alElegir={(d) => cambiar({ desde: d, hasta: d > hasta ? d : hasta })}
                className="flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold">{corto(desde)}</SelectorFecha>
            </div>
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Hasta</span>
              <SelectorFecha valor={hasta} alinear="izquierda" alElegir={(d) => cambiar({ hasta: d, desde: d < desde ? d : desde })}
                className="flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold">{corto(hasta)}</SelectorFecha>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {atajos.map((a) => (
                <button key={a.texto} onClick={() => cambiar({ desde: a.desde, hasta: a.hasta })}
                  className={cx('rounded-full px-3 py-1.5 text-xs font-semibold transition', desde === a.desde && hasta === a.hasta ? 'bg-brand text-white' : 'bg-brand-soft text-brand hover:bg-brand/15')}>{a.texto}</button>
              ))}
            </div>
            <span className="flex-1" />
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold">Doctor</span>
              <select value={doctorId ?? ''} onChange={(e) => cambiar({ doctor: e.target.value || null })}
                className="h-10 rounded-xl border border-line bg-white px-3 text-sm font-semibold outline-none focus:border-brand">
                <option value="">Todos los doctores</option>
                {doctores.data?.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
              </select>
            </label>
          </div>
        </Tarjeta>
      )}

      {vista === 'cobrar' ? (
        cobrar.error ? <Aviso>{(cobrar.error as ApiError).message}</Aviso> : !cobrar.data ? <Cargando /> : <VistaCobrar d={cobrar.data} />
      ) : reporte.error ? <Aviso>{(reporte.error as ApiError).message}</Aviso> : !r ? <Cargando texto="Armando el reporte…" /> : (
        <div className={cx('flex flex-col gap-5 transition-opacity', reporte.isPlaceholderData && 'opacity-60')}>
          {vista === 'ingresos' && <VistaIngresos r={r} />}
          {vista === 'tratamientos' && <VistaTratamientos r={r} />}
          {vista === 'pacientes' && <VistaPacientes r={r} />}
          {vista === 'agenda' && <VistaAgenda r={r} />}
        </div>
      )}
    </Pagina>
  );
}

/** Etiquetas de cada barra de la serie (día o mes). */
function serie(r: Reporte, valor: (s: Reporte['ingresos']['serie'][number]) => number, valor2?: (s: Reporte['ingresos']['serie'][number]) => number): Barra[] {
  return r.ingresos.serie.map((s) => {
    const fecha = new Date(mediodia(r.agrupado === 'dia' ? s.periodo : `${s.periodo}-15`));
    return {
      clave: s.periodo, valor: valor(s), valor2: valor2?.(s),
      etiqueta: r.agrupado === 'dia' ? String(Number(s.periodo.slice(8))) : mayuscula(fMes.format(fecha)).replace('.', ''),
      titulo: mayuscula(r.agrupado === 'dia' ? fDia.format(fecha) : fMesAnio.format(fecha)),
    };
  });
}

function Rejilla({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">{children}</div>;
}

// ── Ingresos ──
function VistaIngresos({ r }: { r: Reporte }) {
  const i = r.ingresos;
  const egresos = i.egresos !== null;
  return (
    <>
      <Rejilla>
        <Cifra etiqueta="Ingresos" valor={soles(i.total)} variacion={i.variacion} detalle={i.anterior > 0 ? `vs ${soles(i.anterior)} el periodo anterior` : undefined} icono={<TrendingUp className="size-4" />} color="#15803d" />
        {egresos
          ? <Cifra etiqueta="Gastos (egresos)" valor={soles(i.egresos!)} detalle="Materiales, pagos y otros" icono={<Receipt className="size-4" />} color="#d93636" />
          : <Cifra etiqueta="Pagos recibidos" valor={numero(i.pagos)} detalle="del doctor elegido" icono={<Receipt className="size-4" />} />}
        {egresos
          ? <Cifra etiqueta="Ganancia" valor={soles(i.neto!)} detalle={i.total > 0 ? `${pct(i.neto!, i.total)}% de lo que entró` : undefined} icono={<Wallet className="size-4" />} color="#4a6cd8" />
          : <Cifra etiqueta="Pacientes que pagaron" valor={numero(i.pacientesQuePagaron)} icono={<Users className="size-4" />} />}
        <Cifra etiqueta="Promedio por paciente" valor={i.ticketPromedio != null ? soles(i.ticketPromedio) : '—'}
          detalle={`${i.pacientesQuePagaron} paciente${i.pacientesQuePagaron === 1 ? '' : 's'} · ${i.pagos} pagos`} icono={<Users className="size-4" />} color="#742284" />
      </Rejilla>

      <Tarjeta titulo={egresos ? `Ingresos y gastos por ${r.agrupado === 'dia' ? 'día' : 'mes'}` : `Ingresos por ${r.agrupado === 'dia' ? 'día' : 'mes'}`}>
        <Barras datos={serie(r, (s) => s.ingresos, egresos ? (s) => s.egresos : undefined)} formato={soles}
          color="#4a6cd8" color2="#f47c5b" nombre="Ingresos" nombre2="Gastos" />
      </Tarjeta>

      <div className="grid gap-5 lg:grid-cols-2">
        <Tarjeta titulo="¿Cómo pagan?">
          <Dona formato={soles} centro={{ valor: String(i.pagos), texto: 'pagos' }}
            partes={i.porMetodo.map((m) => ({ clave: m.metodo, texto: NOMBRE_METODO[m.metodo], valor: m.total, color: COLOR_METODO[m.metodo] }))} />
        </Tarjeta>
        <Tarjeta titulo="Por doctor">
          <BarrasH formato={soles} filas={i.porDoctor.map((d) => ({
            clave: String(d.id), texto: d.nombre, valor: d.total, color: d.color, detalle: `${pct(d.total, i.total)}%`,
          }))} />
        </Tarjeta>
      </div>
    </>
  );
}

// ── Tratamientos ──
function VistaTratamientos({ r }: { r: Reporte }) {
  const t = r.tratamientos;
  const [por, setPor] = useState<'veces' | 'monto'>('veces');
  const ranking = [...t.ranking].sort((a, b) => b[por] - a[por]);
  const p = t.presupuestado;
  return (
    <>
      <Rejilla>
        <Cifra etiqueta="Tratamientos realizados" valor={numero(t.realizados)} detalle={`${t.ranking.length} tipo${t.ranking.length === 1 ? '' : 's'} distintos`} icono={<Stethoscope className="size-4" />} />
        <Cifra etiqueta="Valor de lo realizado" valor={soles(t.monto)} detalle="a precio del plan" icono={<CircleDollarSign className="size-4" />} color="#15803d" />
        <Cifra etiqueta="Presupuestado en el periodo" valor={soles(p.monto)} detalle={`${pct(p.montoHecho, p.monto)}% ya realizado`} icono={<Receipt className="size-4" />} color="#742284" />
        <Link to="/pacientes?segmento=sin_cita" className="block transition hover:-translate-y-0.5">
          <Cifra etiqueta="Planes a medias" valor={`${t.abandonados.pacientes} paciente${t.abandonados.pacientes === 1 ? '' : 's'}`}
            detalle={<span className="font-semibold text-warn">{soles(t.abandonados.monto)} sin hacer · ver →</span>} icono={<CalendarX className="size-4" />} color="#b45309" />
        </Link>
      </Rejilla>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Tarjeta titulo="Los más realizados" accion={
          <div className="flex gap-1 rounded-full bg-canvas p-1 text-xs font-semibold">
            {([['veces', 'Cantidad'], ['monto', 'Dinero']] as const).map(([id, texto]) => (
              <button key={id} onClick={() => setPor(id)} className={cx('rounded-full px-3 py-1 transition', por === id ? 'bg-white text-ink shadow-sm' : 'text-muted')}>{texto}</button>
            ))}
          </div>
        }>
          <BarrasH formato={por === 'veces' ? (n) => `${n} ${n === 1 ? 'vez' : 'veces'}` : soles}
            filas={ranking.map((x, k) => ({
              clave: x.nombre, valor: x[por], color: COLORES[k % COLORES.length],
              texto: <>{x.nombre} <span className="font-normal text-muted">· {x.categoria}</span></>,
              detalle: por === 'veces' ? soles(x.monto) : `${x.veces}×`,
            }))} />
        </Tarjeta>
        <div className="flex flex-col gap-5">
          <Tarjeta titulo="Por especialidad">
            <Dona formato={soles} partes={t.porCategoria.map((c, k) => ({ clave: c.categoria, texto: c.categoria, valor: c.monto, color: COLORES[k % COLORES.length] }))} />
          </Tarjeta>
          <Tarjeta titulo="Lo presupuestado, ¿se hizo?">
            <p className="text-[13px] text-muted">De los tratamientos que se presupuestaron en este periodo ({p.pacientes} paciente{p.pacientes === 1 ? '' : 's'}):</p>
            <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-line">
              <motion.div className="h-full bg-ok" initial={{ width: 0 }} animate={{ width: `${pct(p.montoHecho, p.monto)}%` }} transition={{ duration: 0.6 }} />
            </div>
            <div className="mt-2 flex justify-between text-xs">
              <span><b className="text-ok">Hecho {soles(p.montoHecho)}</b> · {p.hechos} de {p.items}</span>
              <span className="text-muted">Falta {soles(p.monto - p.montoHecho)}</span>
            </div>
          </Tarjeta>
        </div>
      </div>
    </>
  );
}

// ── Pacientes ──
function VistaPacientes({ r }: { r: Reporte }) {
  const p = r.pacientes;
  const atendidos = p.primeraVez + p.regresaron;
  return (
    <>
      <Rejilla>
        <Cifra etiqueta="Pacientes atendidos" valor={numero(p.atendidos)} detalle={`${p.atenciones} atenciones`} icono={<HeartPulse className="size-4" />} />
        <Cifra etiqueta="Pacientes nuevos" valor={numero(p.nuevos)} detalle="registrados en el periodo" icono={<UserPlus className="size-4" />} color="#15803d" />
        <Cifra etiqueta="Volvieron" valor={`${pct(p.regresaron, atendidos)}%`} detalle={`${p.regresaron} ya habían venido antes`} icono={<Repeat className="size-4" />} color="#742284" />
        <Cifra etiqueta="Visitas por paciente" valor={String(p.promedioVisitas).replace('.', ',')} detalle="en promedio" icono={<CalendarCheck className="size-4" />} color="#f47c5b" />
      </Rejilla>

      <Tarjeta titulo={`Pacientes nuevos por ${r.agrupado === 'dia' ? 'día' : 'mes'}`}>
        <Barras datos={serie(r, (s) => s.nuevos)} formato={(n) => `${n} nuevo${n === 1 ? '' : 's'}`} color="#15803d" alto="h-40" />
      </Tarjeta>

      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-4">
        <Tarjeta titulo="¿Cuántas veces vinieron?">
          <BarrasH formato={(n) => `${n} pac.`} filas={p.frecuencia.map((f, k) => ({ clave: f.etiqueta, texto: f.etiqueta, valor: f.pacientes, color: COLORES[k] }))} />
        </Tarjeta>
        <Tarjeta titulo="Edades">
          <BarrasH formato={(n) => `${n} pac.`} filas={p.edades.map((e) => ({ clave: e.etiqueta, texto: e.etiqueta, valor: e.pacientes, color: '#4a6cd8' }))} />
          {p.sinEdad > 0 && <p className="mt-3 text-xs text-muted">{p.sinEdad} sin fecha de nacimiento registrada.</p>}
        </Tarjeta>
        <Tarjeta titulo="¿Cómo nos conocieron?">
          <BarrasH formato={(n) => `${n} pac.`} vacio="Sin pacientes nuevos en este periodo."
            filas={p.fuentes.map((f, k) => ({ clave: f.fuente, texto: f.fuente, valor: f.pacientes, color: f.fuente === 'Sin dato' ? '#8a92a8' : COLORES[k % COLORES.length] }))} />
          <p className="mt-3 text-xs text-muted">De los {p.nuevos} pacientes nuevos. Se pregunta al registrarlos.</p>
        </Tarjeta>
        <Tarjeta titulo="Mujeres y hombres">
          <Dona formato={(n) => String(n)} centro={{ valor: String(p.atendidos), texto: 'pacientes' }} partes={[
            { clave: 'f', texto: 'Mujeres', valor: p.sexo.femenino, color: '#c0469a' },
            { clave: 'm', texto: 'Hombres', valor: p.sexo.masculino, color: '#4a6cd8' },
            { clave: 'o', texto: 'Sin dato', valor: p.sexo.otro, color: '#8a92a8' },
          ]} />
        </Tarjeta>
      </div>
    </>
  );
}

// ── Agenda ──
function VistaAgenda({ r }: { r: Reporte }) {
  const a = r.agenda;
  const e = a.estados;
  const horas = a.porDoctor.reduce((s, d) => s + d.horas, 0);
  return (
    <>
      <Rejilla>
        <Cifra etiqueta="Citas agendadas" valor={numero(a.total)} detalle={`${e.atendida ?? 0} atendidas`} icono={<CalendarDays className="size-4" />} />
        <Cifra etiqueta="Asistencia" valor={a.asistencia != null ? `${a.asistencia}%` : '—'} detalle={`${e.no_asistio ?? 0} no vinieron`} icono={<CalendarCheck className="size-4" />} color="#15803d" />
        <Cifra etiqueta="Canceladas" valor={numero(e.cancelada ?? 0)} detalle={`${pct(e.cancelada ?? 0, a.total)}% de las citas`} icono={<CalendarX className="size-4" />} color="#d93636" />
        <Cifra etiqueta="Horas de sillón" valor={`${String(Math.round(horas * 10) / 10).replace('.', ',')} h`} detalle="reservadas (sin canceladas)" icono={<Clock className="size-4" />} color="#742284" />
      </Rejilla>

      <Tarjeta titulo="¿Cómo terminaron las citas?">
        <Apilada partes={Object.entries(COLOR_ESTADO).map(([k, [texto, color]]) => ({ clave: k, texto, color, valor: e[k as keyof typeof e] ?? 0 }))} />
      </Tarjeta>

      <div className="grid gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Días más llenos">
          <Barras datos={a.porDia.map((d) => ({ clave: String(d.dia), etiqueta: DIAS[d.dia - 1], titulo: DIAS[d.dia - 1], valor: d.total }))}
            formato={(n) => `${n} cita${n === 1 ? '' : 's'}`} alto="h-36" />
        </Tarjeta>
        <Tarjeta titulo="Horas más pedidas">
          <Barras datos={a.porHora.map((h) => ({ clave: String(h.hora), etiqueta: `${h.hora}h`, titulo: `${h.hora}:00 a ${h.hora + 1}:00`, valor: h.total }))}
            formato={(n) => `${n} cita${n === 1 ? '' : 's'}`} color="#f47c5b" alto="h-36" />
        </Tarjeta>
      </div>

      <Tarjeta titulo="Por doctor">
        {!a.porDoctor.length ? <p className="py-6 text-center text-sm text-muted">Sin citas en este periodo.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="text-[11px] font-bold tracking-wide text-subtle">
                <tr className="[&>th]:py-2 [&>th]:pr-3"><th>DOCTOR</th><th className="text-right">CITAS</th><th className="text-right">ATENDIDAS</th><th className="text-right">NO VINIERON</th><th className="text-right">HORAS</th><th className="w-1/3">ASISTENCIA</th></tr>
              </thead>
              <tbody>
                {a.porDoctor.map((d) => {
                  const asis = pct(d.atendidas, d.atendidas + d.faltas);
                  return (
                    <tr key={d.id} className="border-t border-line [&>td]:py-3 [&>td]:pr-3">
                      <td><span className="flex items-center gap-2 font-semibold"><span className="size-2.5 rounded-full" style={{ background: d.color }} />{d.nombre}</span></td>
                      <td className="text-right font-semibold">{d.citas}</td>
                      <td className="text-right">{d.atendidas}</td>
                      <td className="text-right">{d.faltas}</td>
                      <td className="text-right">{String(d.horas).replace('.', ',')}</td>
                      <td>
                        <span className="flex items-center gap-2">
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas"><motion.span className="block h-full rounded-full bg-ok" initial={{ width: 0 }} animate={{ width: `${asis}%` }} /></span>
                          <span className="w-9 text-right text-xs font-bold">{d.atendidas + d.faltas ? `${asis}%` : '—'}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
    </>
  );
}

// ── Por cobrar ──
const TONO_TRAMO: Record<string, string> = { reciente: '#15803d', '30': '#f59e0b', '60': '#ea580c', '90': '#d93636' };
const tramoDe = (dias: number) => (dias >= 90 ? '90' : dias >= 60 ? '60' : dias >= 30 ? '30' : 'reciente');

function VistaCobrar({ d }: { d: PorCobrar }) {
  const [tramo, setTramo] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState(false);
  const lista = d.deudores.filter((x) => !tramo || tramoDe(x.dias) === tramo);
  if (!d.pacientes) {
    return (
      <Tarjeta>
        <div className="py-10 text-center">
          <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-ok-soft text-ok"><CircleDollarSign className="size-7" /></span>
          <p className="text-lg font-bold">Nadie debe nada 🎉</p>
          <p className="text-sm text-muted">Todos los pacientes están al día con lo que se les ha hecho.</p>
        </div>
      </Tarjeta>
    );
  }
  return (
    <>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,1fr))] md:gap-4">
        <div className="col-span-full rounded-3xl bg-ink px-5 py-5 text-white md:col-span-1">
          <p className="text-[13px] font-medium text-white/70">Total por cobrar</p>
          <p className="mt-1 text-[28px] font-bold tracking-[-0.03em]">{soles(d.total)}</p>
          <p className="text-xs text-white/70">{d.pacientes} paciente{d.pacientes === 1 ? '' : 's'} con deuda</p>
        </div>
        {d.tramos.map((t) => (
          <button key={t.clave} onClick={() => setTramo(tramo === t.clave ? null : t.clave)} aria-pressed={tramo === t.clave}
            className={cx('rounded-3xl px-4 py-4 text-left transition', tramo === t.clave ? 'bg-white shadow-lg ring-2' : 'vidrio hover:-translate-y-0.5')}
            style={tramo === t.clave ? { ['--tw-ring-color' as string]: TONO_TRAMO[t.clave] } : undefined}>
            <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: TONO_TRAMO[t.clave] }}>
              <span className="size-2 rounded-full bg-current" />{t.etiqueta}
            </span>
            <p className="mt-1 text-xl font-bold">{soles(t.monto)}</p>
            <p className="text-xs text-muted">{t.pacientes} paciente{t.pacientes === 1 ? '' : 's'}</p>
          </button>
        ))}
      </div>

      <Tarjeta className="!p-0">
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 md:px-5">
          <h2 className="flex-1 text-[17px] font-bold">{tramo ? d.tramos.find((t) => t.clave === tramo)!.etiqueta : 'Todos los que deben'} <span className="text-sm font-medium text-muted">· {lista.length}</span></h2>
          <Boton variante="whatsapp" chico onClick={() => setMensajes(true)} disabled={!lista.length}><MessageCircle className="size-3.5" /> Recordar a {lista.length === 1 ? '1 paciente' : `los ${lista.length}`}</Boton>
        </header>
        <ul className="divide-y divide-line">
          {lista.map((x) => {
            const color = TONO_TRAMO[tramoDe(x.dias)];
            const wa = enlaceWhatsApp(x.telefono, `Hola ${x.nombres.split(' ')[0]}, te recordamos que tienes un saldo pendiente de ${soles(x.saldo)}. ¡Gracias!`);
            return (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5">
                <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: color }} />
                <Link to={`/pacientes/${x.id}?pestana=cuenta`} className="min-w-0 flex-1 basis-48 hover:text-brand">
                  <p className="truncate text-[14px] font-semibold">{x.nombres} {x.apellidos}</p>
                  <p className="text-xs text-muted">{x.hc}{x.telefono ? ` · ${x.telefono}` : ''}{x.doctor ? ` · ${x.doctor.nombre}` : ''}</p>
                </Link>
                <span className="w-44 text-xs">
                  <span className="block font-semibold" style={{ color }}>{x.debeDesde ? `Debe hace ${x.dias} día${x.dias === 1 ? '' : 's'}` : 'Debe'}</span>
                  <span className="text-muted">{x.debeDesde ? `desde el ${fechaBreve(x.debeDesde)}` : ''}{x.cargosSinPagar > 1 ? ` · ${x.cargosSinPagar} sin pagar` : ''}</span>
                </span>
                <span className="w-40 text-xs">
                  {x.proximaCita
                    ? <Link to={`/agenda?fecha=${diaDe(x.proximaCita.inicio)}&cita=${x.proximaCita.id}`} className="inline-block rounded-lg bg-brand-soft px-2 py-1 font-semibold text-brand hover:bg-brand/15">Viene {fechaCita(x.proximaCita.inicio)}</Link>
                    : <span className="text-muted">Sin cita próxima</span>}
                  {x.cuotaVencida && <span className="mt-1 block font-semibold text-danger">Cuota {x.cuotaVencida.numero} vencida</span>}
                </span>
                <span className="w-28 text-right text-[15px] font-extrabold text-danger">{soles(x.saldo)}</span>
                <span className="flex gap-1">
                  {wa && <a href={wa} target="_blank" rel="noreferrer" title="Recordar por WhatsApp" className="grid size-9 place-items-center rounded-full bg-wa/10 text-wa transition hover:bg-wa hover:text-white"><MessageCircle className="size-4" /></a>}
                  <Link to={`/pacientes/${x.id}?pestana=cuenta`} className="rounded-full bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink/85">Cobrar</Link>
                </span>
              </li>
            );
          })}
        </ul>
      </Tarjeta>
      {mensajes && <EnviarMensajes lista={lista} cerrar={() => setMensajes(false)}
        plantilla="Hola {nombre}, te saludamos de {clinica}. Te recordamos que tienes un saldo pendiente de {saldo}. Puedes pagarlo en tu próxima visita o por Yape/Plin. ¡Gracias!" />}
    </>
  );
}

// ── Exportar ──
function exportarReporte(vista: Vista, r: Reporte, doctor?: string) {
  const titulo = [[`Reporte de ${vista}`, `Del ${r.desde} al ${r.hasta}`, doctor ?? 'Todos los doctores'], []];
  const nombre = `reporte_${vista}_${r.desde}_a_${r.hasta}`;
  if (vista === 'ingresos') {
    const i = r.ingresos;
    descargarCsv(nombre, [...titulo,
      ['Ingresos', i.total.toFixed(2)], ['Periodo anterior', i.anterior.toFixed(2)], ['Gastos', i.egresos?.toFixed(2) ?? ''], ['Ganancia', i.neto?.toFixed(2) ?? ''],
      ['Pagos', i.pagos], ['Pacientes que pagaron', i.pacientesQuePagaron], [],
      [r.agrupado === 'dia' ? 'Día' : 'Mes', 'Ingresos (S/)', 'Gastos (S/)'], ...i.serie.map((s) => [s.periodo, s.ingresos.toFixed(2), s.egresos.toFixed(2)]), [],
      ['Método', 'Pagos', 'Total (S/)'], ...i.porMetodo.map((m) => [NOMBRE_METODO[m.metodo], m.pagos, m.total.toFixed(2)]), [],
      ['Doctor', 'Pagos', 'Total (S/)'], ...i.porDoctor.map((d) => [d.nombre, d.pagos, d.total.toFixed(2)]),
    ]);
  } else if (vista === 'tratamientos') {
    const t = r.tratamientos;
    descargarCsv(nombre, [...titulo,
      ['Tratamientos realizados', t.realizados], ['Valor (S/)', t.monto.toFixed(2)],
      ['Presupuestado (S/)', t.presupuestado.monto.toFixed(2)], ['De eso ya realizado (S/)', t.presupuestado.montoHecho.toFixed(2)],
      ['Planes a medias (pacientes)', t.abandonados.pacientes], ['Planes a medias (S/)', t.abandonados.monto.toFixed(2)], [],
      ['Tratamiento', 'Especialidad', 'Veces', 'Pacientes', 'Monto (S/)'], ...t.ranking.map((x) => [x.nombre, x.categoria, x.veces, x.pacientes, x.monto.toFixed(2)]), [],
      ['Especialidad', 'Veces', 'Monto (S/)'], ...t.porCategoria.map((c) => [c.categoria, c.veces, c.monto.toFixed(2)]),
    ]);
  } else if (vista === 'pacientes') {
    const p = r.pacientes;
    descargarCsv(nombre, [...titulo,
      ['Pacientes atendidos', p.atendidos], ['Atenciones', p.atenciones], ['Nuevos', p.nuevos], ['Primera vez', p.primeraVez], ['Volvieron', p.regresaron],
      ['Visitas por paciente', p.promedioVisitas], [],
      [r.agrupado === 'dia' ? 'Día' : 'Mes', 'Nuevos'], ...r.ingresos.serie.map((s) => [s.periodo, s.nuevos]), [],
      ['Veces que vinieron', 'Pacientes'], ...p.frecuencia.map((f) => [f.etiqueta, f.pacientes]), [],
      ['Edad', 'Pacientes'], ...p.edades.map((e) => [e.etiqueta, e.pacientes]), [],
      ['Mujeres', p.sexo.femenino], ['Hombres', p.sexo.masculino], ['Sin dato', p.sexo.otro], [],
      ['Cómo nos conocieron', 'Pacientes nuevos'], ...p.fuentes.map((f) => [f.fuente, f.pacientes]),
    ]);
  } else {
    const a = r.agenda;
    descargarCsv(nombre, [...titulo,
      ['Estado', 'Citas'], ...Object.entries(COLOR_ESTADO).map(([k, [t]]) => [t, a.estados[k as keyof typeof a.estados] ?? 0]), ['Asistencia (%)', a.asistencia ?? ''], [],
      ['Día', 'Citas'], ...a.porDia.map((d) => [DIAS[d.dia - 1], d.total]), [],
      ['Hora', 'Citas'], ...a.porHora.map((h) => [`${h.hora}:00`, h.total]), [],
      ['Doctor', 'Citas', 'Atendidas', 'No vinieron', 'Horas'], ...a.porDoctor.map((d) => [d.nombre, d.citas, d.atendidas, d.faltas, d.horas]),
    ]);
  }
}

function exportarCobrar(d: PorCobrar) {
  descargarCsv(`por_cobrar_${diaLima()}`, [
    ['HC', 'Paciente', 'Teléfono', 'Debe (S/)', 'Debe desde', 'Días', 'Próxima cita', 'Doctor', 'Cuota vencida'],
    ...d.deudores.map((x) => [
      x.hc, `${x.nombres} ${x.apellidos}`, x.telefono ?? '', x.saldo.toFixed(2), x.debeDesde ? diaDe(x.debeDesde) : '', x.dias,
      x.proximaCita ? fechaCita(x.proximaCita.inicio) : '', x.doctor?.nombre ?? '', x.cuotaVencida ? `Cuota ${x.cuotaVencida.numero}` : '',
    ]),
  ]);
}
