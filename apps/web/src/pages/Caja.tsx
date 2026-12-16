import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Download, Lock, LockOpen, Search } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CerrarCaja } from '../features/caja/CerrarCaja';
import { SelectorFecha } from '../components/Calendario';
import { useConfirmar } from '../lib/confirmar';
import { GraficosCaja } from '../features/caja/GraficosCaja';
import { Pagina } from '../components/Layout';
import { Aviso, Boton, Campo, Cargando, Indicador, Insignia, Tarjeta, Vacio } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { consultas as cq } from '../lib/consultas';
import { cx, diaLima, fechaLarga, hora, mediodia, soles } from '../lib/formato';
import type { CierreCaja, MetodoPago, Movimiento } from '../lib/tipos';

const METODOS: { id: MetodoPago; texto: string }[] = [
  { id: 'efectivo', texto: 'Efectivo' }, { id: 'yape', texto: 'Yape' }, { id: 'plin', texto: 'Plin' },
  { id: 'tarjeta', texto: 'Tarjeta' }, { id: 'transferencia', texto: 'Transferencia' },
];

export function Caja() {
  const [vista, setVista] = useState<'hoy' | 'historial'>('hoy');
  const pestanas = (
    <div role="tablist" className="flex gap-1 rounded-full bg-white p-1 ring-1 ring-line">
      {([['hoy', 'Hoy'], ['historial', 'Historial de pagos']] as const).map(([id, texto]) => (
        <button key={id} role="tab" aria-selected={vista === id} onClick={() => setVista(id)}
          className={cx('rounded-full px-4 py-1.5 text-[13px] font-semibold transition', vista === id ? 'bg-brand text-white' : 'text-muted hover:text-ink')}>{texto}</button>
      ))}
    </div>
  );
  return vista === 'hoy' ? <CajaHoy pestanas={pestanas} /> : <Historial pestanas={pestanas} />;
}

function CajaHoy({ pestanas }: { pestanas: ReactNode }) {
  const consultas = useQueryClient();
  const caja = useQuery(cq.caja());
  // /caja?cerrar=AAAA-MM-DD abre el cierre de ese día (desde los pendientes del Inicio)
  const [params, setParams] = useSearchParams();
  const [cerrando, setCerrando] = useState<string | null>(() => params.get('cerrar'));
  const cerrarModal = () => { setCerrando(null); if (params.get('cerrar')) setParams({}, { replace: true }); };
  const [f, setF] = useState({ tipo: 'ingreso' as 'ingreso' | 'egreso', concepto: '', monto: '', metodo: 'efectivo' as MetodoPago });

  const registrar = useMutation({
    mutationFn: () => api('/caja', { body: { ...f, monto: Number(f.monto) } }),
    onSuccess: () => {
      setF({ ...f, concepto: '', monto: '' });
      consultas.invalidateQueries({ queryKey: ['caja'] });
      consultas.invalidateQueries({ queryKey: ['resumen'] });
    },
  });
  const confirmar = useConfirmar();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await confirmar({
      tono: f.tipo === 'ingreso' ? 'pago' : 'peligro', titulo: f.tipo === 'ingreso' ? '¿Registrar este ingreso?' : '¿Registrar este gasto?',
      monto: soles(Number(f.monto) || 0), textoBoton: 'Sí, registrar',
      detalle: [['Concepto', f.concepto || '—'], ['Método', METODO_TEXTO[f.metodo]]],
    });
    if (ok) registrar.mutate();
  };
  const r = caja.data?.resumen;
  const error = registrar.error as ApiError | null;

  if (caja.error) return <Pagina titulo="Caja" acciones={pestanas}><Aviso>{(caja.error as ApiError).message}</Aviso></Pagina>;

  return (
    <Pagina titulo="Caja" subtitulo="Movimientos de hoy" acciones={pestanas}>
      <div className="grid grid-cols-2 gap-5 xl:grid-cols-4">
        <Indicador etiqueta="Ingresos de hoy" valor={r ? soles(r.ingresos) : '—'} />
        <Indicador etiqueta="Egresos de hoy" valor={r ? soles(r.egresos) : '—'} />
        <Indicador etiqueta="Saldo del día" valor={r ? soles(r.saldo) : '—'} />
        <Indicador etiqueta="En efectivo" valor={r ? soles(r.efectivo) : '—'} detalle={r && `Digital: ${soles(r.digital)}`} tono="muted" />
      </div>

      <EstadoCierre cierre={caja.data?.cierre ?? null} hay={!!caja.data?.movimientos.length} abrir={() => setCerrando(diaLima())} />

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        <Tarjeta titulo="Movimientos de hoy">
          {caja.isLoading ? <Cargando /> : !caja.data?.movimientos.length ? <Vacio>Aún no hay movimientos hoy.</Vacio> : (
            <ul className="text-[13px]">
              {caja.data.movimientos.map((m) => <FilaMovimiento key={m.id} m={m} />)}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Otro ingreso o gasto">
          <p className="-mt-1 mb-3 text-xs text-muted">Para gastos del consultorio o ingresos que no son de un paciente. Los pagos de pacientes se cobran en su ficha, pestaña <b>Cuenta</b>.</p>
          <form onSubmit={enviar} className="space-y-4">
            <Opciones valor={f.tipo} cambiar={(tipo) => setF({ ...f, tipo })} opciones={[{ id: 'ingreso', texto: 'Ingreso' }, { id: 'egreso', texto: 'Egreso' }]} />
            <Campo etiqueta="Concepto" value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} required />
            <Campo etiqueta="Monto (S/)" type="number" min="0.01" step="0.01" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} required />
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Método de pago</span>
              <Opciones valor={f.metodo} cambiar={(metodo) => setF({ ...f, metodo })} opciones={METODOS} />
            </div>
            {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
            <Boton type="submit" cargando={registrar.isPending} className="w-full">Registrar</Boton>
          </form>
        </Tarjeta>
      </div>
      {cerrando && <CerrarCaja fecha={cerrando} cerrar={cerrarModal} />}
    </Pagina>
  );
}

/** Franja del cierre de hoy: si ya se cerró, cómo quedó; si no, el botón para cerrarla. */
function EstadoCierre({ cierre, hay, abrir }: { cierre: CierreCaja | null; hay: boolean; abrir: () => void }) {
  if (cierre) {
    const ok = cierre.diferencia === 0;
    return (
      <div className={cx('flex flex-wrap items-center gap-3 rounded-3xl px-5 py-3.5', ok ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
        <Lock className="size-5 shrink-0" />
        <p className="flex-1 text-sm">
          <b>Caja cerrada</b> por {cierre.por} a las {hora(cierre.creadoEn)} ·{' '}
          {ok ? 'cuadró exacto' : cierre.diferencia > 0 ? `sobraron ${soles(cierre.diferencia)}` : `faltaron ${soles(-cierre.diferencia)}`}
          {cierre.nota && <span className="opacity-80"> · “{cierre.nota}”</span>}
        </p>
        <button onClick={abrir} className="text-xs font-semibold underline-offset-2 hover:underline">Ver o corregir</button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-ink px-5 py-3.5 text-white">
      <LockOpen className="size-5 shrink-0 text-white/70" />
      <p className="flex-1 text-sm"><b>La caja de hoy está abierta.</b> <span className="text-white/70">Al terminar el día, cuenta el efectivo y ciérrala.</span></p>
      <button onClick={abrir} disabled={!hay} className="rounded-full bg-white px-4 py-2 text-[13px] font-bold text-ink transition hover:bg-white/90 disabled:opacity-50">Cerrar caja</button>
    </div>
  );
}

/** Cada día del periodo con su cierre: cuadró, sobró o faltó. */
function CierresDelPeriodo({ desde, hasta }: { desde: string; hasta: string }) {
  const cierres = useQuery(cq.cierresCaja(desde, hasta));
  const lista = cierres.data ?? [];
  if (!lista.length) return null;
  const neto = lista.reduce((s, c) => s + c.diferencia, 0);
  return (
    <Tarjeta titulo="Cierres de caja" accion={
      <span className={cx('rounded-full px-3 py-1 text-xs font-bold', Math.abs(neto) < 0.1 ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
        {Math.abs(neto) < 0.1 ? 'Todo cuadra' : `${neto > 0 ? 'Sobra' : 'Falta'} ${soles(Math.abs(neto))} en total`}
      </span>
    }>
      <ul className="divide-y divide-line text-[13px]">
        {lista.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
            <span className="w-32 font-semibold capitalize">{fechaLarga(mediodia(c.fecha)).split(',')[0]} {Number(c.fecha.slice(8))}</span>
            <span className="text-muted">Sistema {soles(c.esperado)} · contado {soles(c.contado)}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">{c.nota && `“${c.nota}”`} · {c.por}</span>
            <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-bold', c.diferencia === 0 ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
              {c.diferencia === 0 ? 'Cuadró' : c.diferencia > 0 ? `+${soles(c.diferencia)}` : `−${soles(-c.diferencia)}`}
            </span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

const METODO_TEXTO = Object.fromEntries(METODOS.map((m) => [m.id, m.texto])) as Record<MetodoPago, string>;
const nombrePaciente = (m: Movimiento) => (m.paciente ? `${m.paciente.nombres} ${m.paciente.apellidos}` : null);
const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
const fDiaCorto = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short' });
const diaCorto = (dia: string) => fDiaCorto.format(new Date(mediodia(dia))).replace('.', '');

/** Una fila de movimiento: hora (o fecha), paciente o concepto, método, doctor y monto. */
function FilaMovimiento({ m, conFecha, sinPaciente }: { m: Movimiento; conFecha?: boolean; sinPaciente?: boolean }) {
  const nombre = !sinPaciente && nombrePaciente(m);
  return (
    <li className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-line px-1 py-3 first:border-0 md:grid-cols-[64px_minmax(0,1.5fr)_auto_minmax(0,1fr)_auto] md:px-3">
      <span className="font-semibold leading-tight text-muted">
        {conFecha && <span className="block text-[11px] font-bold text-ink">{diaCorto(diaDe(m.fecha))}</span>}
        {hora(m.fecha)}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">
          {nombre ? <Link to={`/pacientes/${m.paciente!.id}`} className="hover:text-brand hover:underline">{nombre}</Link> : m.concepto}
        </span>
        {nombre && <span className="block truncate text-[11px] text-muted">{m.concepto}</span>}
      </span>
      {/* En el celular, método y doctor bajan a una segunda línea */}
      <span className="col-start-2 row-start-2 flex flex-wrap items-center gap-2 md:contents">
        <span><Insignia>{METODO_TEXTO[m.metodo]}</Insignia></span>
        <span className="text-xs text-muted md:text-[13px] md:text-ink">{m.doctor?.nombre ?? '—'}</span>
      </span>
      <span className={cx('col-start-3 row-start-1 whitespace-nowrap text-right text-sm font-bold md:col-start-auto md:row-start-auto', m.tipo === 'ingreso' ? 'text-ok' : 'text-danger')}>
        {m.tipo === 'ingreso' ? '+' : '−'} {soles(m.monto)}
      </span>
    </li>
  );
}

/** Primer día del mes de una fecha, y meses hacia atrás. */
function inicioMes(dia: string, atras = 0) {
  const [a, m] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 - atras, 1)).toISOString().slice(0, 10);
}
function finMes(dia: string) {
  const [a, m] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/**
 * Historial de pagos: elige un rango de fechas y míralo por fecha (con el total de cada día)
 * o por paciente (cuánto pagó cada uno). Se puede buscar y descargar para Excel.
 */
function Historial({ pestanas }: { pestanas: ReactNode }) {
  const hoy = diaLima();
  const [rango, setRango] = useState({ desde: inicioMes(hoy), hasta: hoy });
  const [agrupar, setAgrupar] = useState<'fecha' | 'paciente'>('fecha');
  const [texto, setTexto] = useState('');
  const [metodo, setMetodo] = useState<MetodoPago | 'todos'>('todos');
  const [tipo, setTipo] = useState<'ingreso' | 'egreso' | 'todos'>('ingreso');
  const datos = useQuery(cq.historialCaja(rango.desde, rango.hasta));

  const filtrados = useMemo(() => {
    const q = texto.trim().toLowerCase();
    return (datos.data?.movimientos ?? []).filter((m) =>
      (tipo === 'todos' || m.tipo === tipo) && (metodo === 'todos' || m.metodo === metodo) &&
      (!q || `${nombrePaciente(m) ?? ''} ${m.paciente?.hc ?? ''} ${m.concepto} ${m.doctor?.nombre ?? ''}`.toLowerCase().includes(q)));
  }, [datos.data, texto, metodo, tipo]);

  const total = (lista: Movimiento[]) => lista.reduce((s, m) => s + (m.tipo === 'ingreso' ? m.monto : -m.monto), 0);
  const ingresos = filtrados.filter((m) => m.tipo === 'ingreso');
  const pacientesUnicos = new Set(ingresos.filter((m) => m.paciente).map((m) => m.paciente!.id)).size;

  const atajos = [
    { texto: 'Hoy', desde: hoy, hasta: hoy },
    { texto: 'Últimos 7 días', desde: diaLima(-6), hasta: hoy },
    { texto: 'Este mes', desde: inicioMes(hoy), hasta: hoy },
    { texto: 'Mes pasado', desde: inicioMes(hoy, 1), hasta: finMes(inicioMes(hoy, 1)) },
  ];

  const descargar = () => {
    const filas = [['Fecha', 'Hora', 'Tipo', 'Paciente', 'HC', 'Concepto', 'Método', 'Doctor', 'Monto (S/)']]
      .concat(filtrados.map((m) => [diaDe(m.fecha), hora(m.fecha), m.tipo, nombrePaciente(m) ?? '', m.paciente?.hc ?? '', m.concepto, METODO_TEXTO[m.metodo], m.doctor?.nombre ?? '', (m.tipo === 'egreso' ? -m.monto : m.monto).toFixed(2)]));
    const csv = '\ufeff' + filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `pagos_${rango.desde}_a_${rango.hasta}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Pagina titulo="Caja" subtitulo="Historial de pagos por fecha y por paciente" acciones={pestanas}>
      <Tarjeta>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">Desde</span>
            <SelectorFecha valor={rango.desde} alinear="izquierda" alElegir={(d) => setRango((r) => ({ desde: d, hasta: d > r.hasta ? d : r.hasta }))}
              className="flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold">
              {diaCorto(rango.desde)} {rango.desde.slice(0, 4)}
            </SelectorFecha>
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">Hasta</span>
            <SelectorFecha valor={rango.hasta} alinear="izquierda" alElegir={(d) => setRango((r) => ({ desde: d < r.desde ? d : r.desde, hasta: d }))}
              className="flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold">
              {diaCorto(rango.hasta)} {rango.hasta.slice(0, 4)}
            </SelectorFecha>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {atajos.map((a) => (
              <button key={a.texto} onClick={() => setRango({ desde: a.desde, hasta: a.hasta })}
                className={cx('rounded-full px-3 py-1.5 text-xs font-semibold transition', rango.desde === a.desde && rango.hasta === a.hasta ? 'bg-brand text-white' : 'bg-brand-soft text-brand')}>{a.texto}</button>
            ))}
          </div>
          <span className="flex-1" />
          <label className="relative block w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar paciente, HC o concepto…" aria-label="Buscar"
              className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm outline-none focus:border-brand" />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Opciones valor={tipo} cambiar={setTipo} opciones={[{ id: 'ingreso', texto: 'Pagos recibidos' }, { id: 'egreso', texto: 'Egresos' }, { id: 'todos', texto: 'Todo' }]} />
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <Opciones valor={metodo} cambiar={setMetodo} opciones={[{ id: 'todos' as const, texto: 'Todos los métodos' }, ...METODOS]} />
        </div>
      </Tarjeta>

      <div className="grid grid-cols-2 gap-5 xl:grid-cols-4">
        <Indicador etiqueta="Total del periodo" valor={soles(total(filtrados))} detalle={`${filtrados.length} movimiento${filtrados.length === 1 ? '' : 's'}`} />
        <Indicador etiqueta="Pagos recibidos" valor={soles(total(ingresos))} detalle={`${ingresos.length} pago${ingresos.length === 1 ? '' : 's'}`} />
        <Indicador etiqueta="Pacientes que pagaron" valor={String(pacientesUnicos)} tono="muted" />
        <Indicador etiqueta="Promedio por pago" valor={ingresos.length ? soles(total(ingresos) / ingresos.length) : '—'} tono="muted" />
      </div>

      <GraficosCaja lista={filtrados} desde={rango.desde} hasta={rango.hasta} />
      <CierresDelPeriodo desde={rango.desde} hasta={rango.hasta} />

      <Tarjeta titulo={agrupar === 'fecha' ? 'Pagos por fecha' : 'Pagos por paciente'} accion={
        <div className="flex flex-wrap items-center gap-2">
          <Opciones valor={agrupar} cambiar={setAgrupar} opciones={[{ id: 'fecha', texto: 'Por fecha' }, { id: 'paciente', texto: 'Por paciente' }]} />
          <Boton variante="secundario" chico onClick={descargar} disabled={!filtrados.length}><Download className="size-4" /> Excel</Boton>
        </div>
      }>
        {datos.error ? <Aviso>{(datos.error as ApiError).message}</Aviso>
          : datos.isLoading ? <Cargando />
          : !filtrados.length ? <Vacio>No hay pagos en este periodo{texto && ' con esa búsqueda'}.</Vacio>
          : agrupar === 'fecha' ? <PorFecha lista={filtrados} total={total} /> : <PorPaciente lista={filtrados} total={total} />}
        {datos.data?.limitado && <p className="mt-3 text-xs text-muted">Se muestran los 2000 movimientos más recientes. Elige un rango más corto para ver todo.</p>}
      </Tarjeta>
    </Pagina>
  );
}

function PorFecha({ lista, total }: { lista: Movimiento[]; total: (l: Movimiento[]) => number }) {
  const dias = new Map<string, Movimiento[]>();
  for (const m of lista) { const d = diaDe(m.fecha); dias.set(d, [...(dias.get(d) ?? []), m]); }
  return (
    <div className="space-y-5">
      {[...dias].map(([dia, movs]) => (
        <section key={dia}>
          <header className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2">
            <h3 className="text-[13px] font-bold">{fechaLarga(mediodia(dia))}</h3>
            <span className="text-[13px] font-bold">{movs.length} · {soles(total(movs))}</span>
          </header>
          <ul className="text-[13px]">{movs.map((m) => <FilaMovimiento key={m.id} m={m} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function PorPaciente({ lista, total }: { lista: Movimiento[]; total: (l: Movimiento[]) => number }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const grupos = new Map<string, { nombre: string; hc?: string; id?: number; movs: Movimiento[] }>();
  for (const m of lista) {
    const k = m.paciente ? String(m.paciente.id) : 'otros';
    const g = grupos.get(k) ?? { nombre: nombrePaciente(m) ?? 'Sin paciente (otros movimientos)', hc: m.paciente?.hc, id: m.paciente?.id, movs: [] };
    g.movs.push(m); grupos.set(k, g);
  }
  const orden = [...grupos].sort((a, b) => (a[0] === 'otros' ? 1 : b[0] === 'otros' ? -1 : total(b[1].movs) - total(a[1].movs)));
  return (
    <ul className="divide-y divide-line">
      {orden.map(([k, g]) => (
        <li key={k}>
          <button onClick={() => setAbierto(abierto === k ? null : k)} aria-expanded={abierto === k}
            className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-1 py-3 text-left md:px-3">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{g.nombre}</span>
              <span className="block text-[11px] text-muted">{g.hc && `${g.hc} · `}{g.movs.length} pago{g.movs.length === 1 ? '' : 's'} · último el {diaCorto(diaDe(g.movs[0].fecha))}</span>
            </span>
            <span className="whitespace-nowrap text-sm font-bold text-ok">{soles(total(g.movs))}</span>
            <ChevronDown className={cx('size-4 text-muted transition', abierto === k && 'rotate-180')} />
          </button>
          {abierto === k && (
            <div className="mb-3 rounded-2xl bg-canvas/60 px-2">
              <ul className="text-[13px]">{g.movs.map((m) => <FilaMovimiento key={m.id} m={m} conFecha sinPaciente />)}</ul>
              {g.id && <Link to={`/pacientes/${g.id}`} className="block py-2.5 text-center text-xs font-semibold text-brand hover:underline">Abrir ficha del paciente</Link>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Opciones<T extends string>({ valor, cambiar, opciones }: { valor: T; cambiar: (v: T) => void; opciones: { id: T; texto: string }[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((o) => (
        <button key={o.id} type="button" onClick={() => cambiar(o.id)} aria-pressed={valor === o.id}
          className={cx('rounded-lg px-3 py-1.5 text-[13px] transition', valor === o.id ? 'bg-brand font-bold text-white' : 'border border-line bg-white font-medium')}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}
