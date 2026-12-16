import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarPlus, Check, CircleCheck, Clock, GripVertical, Pencil, Plus, Search, Shuffle, Sparkles, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { NuevaCita } from '../../components/NuevaCita';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Tarjeta, Vacio } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { cx, fechaCorta, hora, soles } from '../../lib/formato';
import { LIBRES } from '../../lib/citas';
import type { ItemPlan, Plan } from '../../lib/tipos';
import { MiniCuenta } from '../cuenta/CuentaPaciente';
import { useConfirmar } from '../../lib/confirmar';

const fCita = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short' });
const nombre = (t: ItemPlan) => (t.pieza && /^\d+$/.test(t.pieza) && !t.descripcion.includes(t.pieza) ? t.descripcion : t.descripcion.replace(/ · \d+$/, ''));
const pieza = (t: ItemPlan) => (t.pieza && /^\d+$/.test(t.pieza) ? t.pieza : null);
const agendado = (t: ItemPlan) => !!t.cita && !LIBRES.includes(t.cita.estado);
const diaDeCita = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
const minutosEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60_000);

/**
 * Estado de una sesión respecto a su cita: «agendada» si todo está en la cita y cabe en su tiempo;
 * «parcial» (amarillo) si hay procedimientos fuera de la cita o la sesión dura más que la cita.
 */
function estadoSesion(items: ItemPlan[]) {
  const cita = items.find(agendado)?.cita ?? null;
  const sinCita = items.filter((t) => !agendado(t));
  const minutos = items.filter((t) => !agendado(t) || t.cita!.id === cita?.id).reduce((s, t) => s + t.duracionMin, 0);
  const citaMin = cita ? minutosEntre(cita.inicio, cita.fin) : 0;
  const estado: 'agendada' | 'parcial' | 'pendiente' = !cita ? 'pendiente' : sinCita.length || minutos > citaMin ? 'parcial' : 'agendada';
  return { cita, sinCita, minutos, citaMin, estado };
}

/** Color de cada tipo de procedimiento, para reconocerlos de un vistazo. */
const TIPO: Record<string, { texto: string; punto: string; suave: string }> = {
  restauracion: { texto: 'Restauración', punto: 'bg-brand', suave: 'bg-brand-soft text-brand' },
  endodoncia: { texto: 'Endodoncia', punto: 'bg-[#8b5cf6]', suave: 'bg-[#f1ebfe] text-[#6d28d9]' },
  exodoncia: { texto: 'Extracción', punto: 'bg-danger', suave: 'bg-danger-soft text-danger' },
  corona: { texto: 'Corona', punto: 'bg-[#d97706]', suave: 'bg-warn-soft text-warn' },
  implante: { texto: 'Implante', punto: 'bg-[#0891b2]', suave: 'bg-[#e0f5fa] text-[#0e7490]' },
  protesis: { texto: 'Prótesis', punto: 'bg-coral', suave: 'bg-coral-soft text-[#c2410c]' },
  otro: { texto: 'Preventivo / otro', punto: 'bg-ok', suave: 'bg-ok-soft text-ok' },
};
const tipoDe = (t: ItemPlan) => TIPO[t.efecto ?? 'otro'] ?? TIPO.otro;

/**
 * Plan de tratamiento como tablero: cada sesión es una columna y los procedimientos se arrastran
 * de una a otra (o con las flechas, en el celular). Arriba, la ruta del tratamiento y el avance;
 * abajo, lo ya realizado. El dinero vive en la pestaña Cuenta.
 */
export function PlanTratamiento({ pacienteId, alVerCuenta }: { pacienteId: number; alVerCuenta?: () => void }) {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const plan = useQuery(consultas.plan(pacienteId));
  const [agendar, setAgendar] = useState<number[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const columnas = useRef<Record<string, HTMLDivElement | null>>({});
  const clinico = usuario!.rol !== 'recepcion';
  const clave = consultas.plan(pacienteId).queryKey;
  const confirmar = useConfirmar();

  const guardar = (p: Plan) => {
    cliente.setQueryData(clave, p);
    cliente.invalidateQueries({ queryKey: ['atenciones', pacienteId] });
    cliente.invalidateQueries({ queryKey: ['tratamientos', pacienteId] });
    cliente.invalidateQueries({ queryKey: ['plan', pacienteId, 'estado-cuenta'] });
    // La atención abierta (pestaña Hoy) lista los pendientes del plan: se refresca con cada cambio
    cliente.invalidateQueries({ queryKey: ['atencion'] });
  };
  const ruta = `/pacientes/${pacienteId}`;
  const generar = useMutation({
    mutationFn: () => api<{ agregados: number; plan: Plan }>(`${ruta}/plan/desde-odontograma`, { method: 'POST' }),
    onSuccess: (r) => { guardar(r.plan); setAviso(r.agregados ? `Se agregaron ${r.agregados} procedimiento${r.agregados > 1 ? 's' : ''} desde el odontograma.` : 'Todo lo marcado en el odontograma ya está en el plan.'); },
  });
  const repartir = useMutation({ mutationFn: () => api<Plan>(`${ruta}/plan/repartir`, { method: 'POST' }), onSuccess: guardar });
  const mover = useMutation({
    mutationFn: ({ id, sesion }: { id: number; sesion: number | null }) => api<Plan>(`${ruta}/plan/${id}`, { method: 'PATCH', body: { sesion } }),
    // Se mueve al instante en pantalla; el servidor confirma después
    onMutate: ({ id, sesion }) => {
      const antes = cliente.getQueryData<Plan>(clave);
      if (antes) cliente.setQueryData<Plan>(clave, { ...antes, tratamientos: antes.tratamientos.map((t) => (t.id === id ? { ...t, sesion } : t)) });
      return { antes };
    },
    onError: (_e, _v, ctx) => ctx?.antes && cliente.setQueryData(clave, ctx.antes),
    onSuccess: guardar,
  });
  const quitar = useMutation({ mutationFn: (id: number) => api<Plan>(`${ruta}/plan/${id}`, { method: 'DELETE' }), onSuccess: guardar });
  const cambiarPrecio = useMutation({
    mutationFn: ({ id, precio }: { id: number; precio: number }) => api<Plan>(`${ruta}/plan/${id}`, { method: 'PATCH', body: { precio } }),
    onSuccess: guardar,
  });

  const agregar = useMutation({
    mutationFn: (d: NuevoItem & { sesion: number }) => api<Plan>(`${ruta}/plan`, { body: d }),
    onSuccess: guardar,
  });
  const ampliar = useMutation({
    mutationFn: ({ citaId, ...d }: { citaId: number; tratamientoIds: number[]; duracionMin: number }) =>
      api(`/citas/${citaId}/ampliar`, { method: 'PATCH', body: d }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: clave });
      cliente.invalidateQueries({ queryKey: ['citas'] });
      cliente.invalidateQueries({ queryKey: ['atencion'] });
    },
  });
  const editar = useMutation({
    mutationFn: ({ id, ...d }: { id: number; descripcion: string; pieza: string | null; precio: number }) => api<Plan>(`${ruta}/plan/${id}`, { method: 'PATCH', body: d }),
    onSuccess: guardar,
  });

  if (plan.isLoading || !plan.data) return <Tarjeta><Cargando /></Tarjeta>;
  const { tratamientos, cuenta } = plan.data;
  const pendientes = tratamientos.filter((t) => t.estado !== 'completado');
  const hechos = tratamientos.filter((t) => t.estado === 'completado');
  const numeros = [...new Set(pendientes.map((t) => t.sesion).filter((s): s is number => s !== null))].sort((a, b) => a - b);
  const sinSesion = pendientes.filter((t) => t.sesion === null);
  const nueva = Math.max(0, ...tratamientos.map((t) => t.sesion ?? 0)) + 1;
  const error = (generar.error ?? repartir.error ?? mover.error ?? quitar.error ?? cambiarPrecio.error ?? editar.error) as ApiError | null;
  const moverA = (id: number, sesion: number | null) => {
    const t = tratamientos.find((x) => x.id === id);
    if (t && t.sesion !== sesion) mover.mutate({ id, sesion });
  };
  const quitarConfirmado = async (id: number) => {
    const t = tratamientos.find((x) => x.id === id);
    if (!t) return;
    const ok = await confirmar({
      tono: 'peligro', titulo: '¿Quitar del plan?', textoBoton: 'Sí, quitar',
      mensaje: agendado(t) ? 'Este procedimiento ya tiene una cita agendada. La cita no se cancela sola.' : 'Se borra del plan de tratamiento y de la cuenta del paciente.',
      detalle: [['Procedimiento', t.descripcion], ...(pieza(t) ? [['Pieza', pieza(t)!] as [string, string]] : []), ['Precio', soles(t.precio)]],
    });
    if (ok) quitar.mutate(id);
  };
  const irA = (k: string) => columnas.current[k]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });

  return (
    <div className="space-y-5">
      {alVerCuenta && cuenta.totalPlan > 0 && <MiniCuenta cuenta={cuenta} alVer={alVerCuenta} />}

      <Tarjeta titulo="Plan de tratamiento" accion={
        <div className="flex flex-wrap gap-2">
          {clinico && (
            <Boton chico variante="suave" cargando={generar.isPending} onClick={() => generar.mutate()}>
              <Sparkles className="size-3.5" /> Generar desde el odontograma
            </Boton>
          )}
          {pendientes.length > 0 && (
            <Boton chico variante="secundario" cargando={repartir.isPending} onClick={() => repartir.mutate()}>
              <Shuffle className="size-3.5" /> Repartir en sesiones
            </Boton>
          )}
        </div>
      }>
        <AnimatePresence>
          {aviso && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
              <div className="flex items-center gap-2 rounded-xl bg-info-soft px-3.5 py-2.5 text-[13px] font-medium text-info">
                <Sparkles className="size-4" /><span className="flex-1">{aviso}</span>
                <button onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X className="size-4" /></button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!tratamientos.length ? (
          <Vacio>
            El plan está vacío.{clinico && <><br />Marca los hallazgos en el odontograma y pulsa «Generar desde el odontograma».</>}
          </Vacio>
        ) : (
          <>
            <Avance tratamientos={tratamientos} />
            <RutaTratamiento hechos={hechos} numeros={numeros} pendientes={pendientes} irA={irA} />
          </>
        )}
        {error && <div className="mt-3"><Aviso>{error.message}</Aviso></div>}
      </Tarjeta>

      {(pendientes.length > 0 || clinico) && (
        <section aria-label="Sesiones del plan">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h3 className="text-base font-extrabold tracking-tight">Por hacer</h3>
            <p className="text-xs text-muted"><span className="hidden md:inline">Arrastra cada procedimiento a la sesión que quieras. </span>Agrega procedimientos a mano con «+ Agregar». «Agendar» crea la cita.</p>
          </div>
          <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-3">
            {numeros.map((n, k) => (
              <Columna key={n} refCol={(el) => { columnas.current[`s${n}`] = el; }}
                titulo={`Sesión ${k + 1}`} items={pendientes.filter((t) => t.sesion === n)} clinico={clinico} arrastrando={arrastrando}
                anterior={k > 0 ? numeros[k - 1] : undefined} siguiente={numeros[k + 1] ?? nueva}
                alSoltar={(id) => moverA(id, n)} alMover={moverA} alQuitar={quitarConfirmado}
                alPrecio={(id, precio) => cambiarPrecio.mutate({ id, precio })} alAgendar={setAgendar} alArrastrar={setArrastrando}
                alAgregar={clinico ? (d) => agregar.mutateAsync({ ...d, sesion: n }) : undefined}
                alAmpliar={(citaId, ids, min) => ampliar.mutateAsync({ citaId, tratamientoIds: ids, duracionMin: min })}
                alEditar={(id, d) => editar.mutateAsync({ id, ...d })} />
            ))}
            {sinSesion.length > 0 && (
              <Columna refCol={(el) => { columnas.current.sin = el; }} titulo="Sin sesión" items={sinSesion} clinico={clinico} arrastrando={arrastrando}
                siguiente={nueva} alSoltar={(id) => moverA(id, null)} alMover={moverA} alQuitar={quitarConfirmado}
                alPrecio={(id, precio) => cambiarPrecio.mutate({ id, precio })} alAgendar={setAgendar} alArrastrar={setArrastrando}
                alEditar={(id, d) => editar.mutateAsync({ id, ...d })} />
            )}
            <SesionNueva arrastrando={arrastrando} alSoltar={(id) => moverA(id, nueva)}
              alAgregar={clinico ? (d) => agregar.mutateAsync({ ...d, sesion: nueva }) : undefined} />
          </div>
        </section>
      )}

      {hechos.length > 0 && <YaRealizado hechos={hechos} />}

      {agendar && <NuevaCita pacienteId={pacienteId} tratamientoIds={agendar} cerrar={() => setAgendar(null)} />}
    </div>
  );
}

// ───────── Avance: anillo + contadores ─────────
function Avance({ tratamientos }: { tratamientos: ItemPlan[] }) {
  const hechos = tratamientos.filter((t) => t.estado === 'completado');
  const pend = tratamientos.filter((t) => t.estado !== 'completado');
  const agend = pend.filter(agendado);
  const pct = tratamientos.length ? hechos.length / tratamientos.length : 0;
  const minutos = pend.reduce((s, t) => s + t.duracionMin, 0);
  const R = 30, C = 2 * Math.PI * R;
  const datos = [
    { texto: 'Hechos', valor: hechos.length, clase: 'bg-ok-soft text-ok', Icono: CircleCheck },
    { texto: 'Agendados', valor: agend.length, clase: 'bg-brand-soft text-brand', Icono: CalendarCheck },
    { texto: 'Por agendar', valor: pend.length - agend.length, clase: 'bg-canvas text-ink', Icono: CalendarPlus },
  ];
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative size-20 shrink-0">
        <svg viewBox="0 0 72 72" className="size-20 -rotate-90" aria-hidden="true">
          <circle cx="36" cy="36" r={R} fill="none" stroke="var(--color-line)" strokeWidth="8" />
          <motion.circle cx="36" cy="36" r={R} fill="none" stroke="var(--color-ok)" strokeWidth="8" strokeLinecap="round"
            initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${pct * C} ${C}` }} transition={{ duration: 0.8, ease: 'easeOut' }} />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-center leading-none">
          <span><span className="block text-lg font-extrabold">{Math.round(pct * 100)}%</span><span className="text-[10px] font-semibold text-muted">hecho</span></span>
        </span>
      </div>
      <div className="grid flex-1 grid-cols-3 gap-2 sm:max-w-md">
        {datos.map(({ texto, valor, clase, Icono }) => (
          <div key={texto} className={cx('rounded-2xl px-3 py-2.5', clase)}>
            <p className="flex items-center gap-1 text-[11px] font-semibold opacity-80"><Icono className="size-3.5" /> {texto}</p>
            <p className="text-xl font-extrabold">{valor}</p>
          </div>
        ))}
      </div>
      <div className="text-[13px] text-muted">
        <p><b className="text-ink">{tratamientos.length}</b> procedimientos en total</p>
        <p className="flex items-center gap-1"><Clock className="size-3.5" /> Faltan unas {minutos >= 60 ? `${Math.floor(minutos / 60)} h${minutos % 60 ? ` ${minutos % 60} min` : ''}` : `${minutos} min`} de sillón</p>
      </div>
    </div>
  );
}

// ───────── Ruta del tratamiento: hecho → sesión 1 → sesión 2 … ─────────
function RutaTratamiento({ hechos, numeros, pendientes, irA }: { hechos: ItemPlan[]; numeros: number[]; pendientes: ItemPlan[]; irA: (k: string) => void }) {
  const pasos = [
    ...(hechos.length ? [{ k: 'hecho', titulo: 'Realizado', sub: `${hechos.length} procedimiento${hechos.length > 1 ? 's' : ''}`, estado: 'hecho' as const }] : []),
    ...numeros.map((n, i) => {
      const { cita, estado } = estadoSesion(pendientes.filter((t) => t.sesion === n));
      return { k: `s${n}`, titulo: `Sesión ${i + 1}`, sub: cita ? `${fCita.format(new Date(cita.inicio))} · ${hora(cita.inicio)}${estado === 'parcial' ? ' · revisar' : ''}` : 'Por agendar', estado };
    }),
  ];
  if (pasos.length < 2) return null;
  const estilo = {
    hecho: 'bg-ok text-white', agendada: 'bg-brand text-white', parcial: 'bg-warn text-white', pendiente: 'bg-white text-muted ring-2 ring-line',
  };
  return (
    <ol className="mt-6 flex overflow-x-auto pb-1">
      {pasos.map((p, i) => (
        <li key={p.k} className="relative flex min-w-[120px] flex-1 flex-col items-center text-center">
          {i > 0 && <span className={cx('absolute right-1/2 top-4 h-1 w-full -translate-y-1/2 rounded-full', p.estado === 'pendiente' ? 'bg-line' : 'bg-brand/40')} aria-hidden="true" />}
          <motion.button type="button" onClick={() => p.k !== 'hecho' && irA(p.k)} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }}
            initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.07, type: 'spring', stiffness: 300, damping: 18 }}
            aria-label={`${p.titulo}: ${p.sub}`}
            className={cx('relative z-10 grid size-8 place-items-center rounded-full text-xs font-extrabold shadow-sm', estilo[p.estado])}>
            {p.estado === 'hecho' ? <Check className="size-4" strokeWidth={3} /> : p.estado === 'pendiente' ? i + (hechos.length ? 0 : 1) : <CalendarCheck className="size-4" />}
          </motion.button>
          <p className="mt-2 text-xs font-bold">{p.titulo}</p>
          <p className={cx('text-[11px]', p.estado === 'pendiente' ? 'text-subtle' : p.estado === 'hecho' ? 'text-ok' : 'font-semibold text-brand')}>{p.sub}</p>
        </li>
      ))}
    </ol>
  );
}

// ───────── Una sesión (columna del tablero) ─────────
interface PropsColumna {
  titulo: string; items: ItemPlan[]; clinico: boolean; arrastrando: number | null; anterior?: number; siguiente: number;
  refCol: (el: HTMLDivElement | null) => void; alSoltar: (id: number) => void; alMover: (id: number, sesion: number | null) => void;
  alQuitar: (id: number) => void; alPrecio: (id: number, precio: number) => void; alAgendar: (ids: number[]) => void; alArrastrar: (id: number | null) => void;
  alAgregar?: (d: NuevoItem) => Promise<unknown>; alEditar: (id: number, d: DatosItem) => Promise<unknown>;
  alAmpliar?: (citaId: number, ids: number[], minutos: number) => Promise<unknown>;
}

function Columna({ titulo, items, clinico, arrastrando, anterior, siguiente, refCol, alSoltar, alMover, alQuitar, alPrecio, alAgendar, alArrastrar, alAgregar, alEditar, alAmpliar }: PropsColumna) {
  const [encima, setEncima] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [ampliando, setAmpliando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const confirmar = useConfirmar();
  const total = items.reduce((s, t) => s + t.precio, 0);
  const citas = [...new Map(items.filter(agendado).map((t) => [t.cita!.id, t.cita!])).values()];
  const { cita, sinCita, minutos, citaMin, estado } = estadoSesion(items);
  const alargar = minutos > citaMin;

  const ampliarCita = async () => {
    if (!cita || !alAmpliar) return;
    const finNuevo = new Date(Date.parse(cita.inicio) + Math.max(minutos, citaMin) * 60_000).toISOString();
    const ok = await confirmar({
      tono: 'aviso', titulo: alargar ? `¿Alargar la cita a ${minutos} min?` : '¿Sumar a la cita?', textoBoton: alargar ? 'Sí, alargar' : 'Sí, sumar',
      monto: alargar ? `${hora(cita.inicio)} – ${hora(finNuevo)}` : undefined,
      detalle: [
        ['Cita', `${fCita.format(new Date(cita.inicio))} · ${hora(cita.inicio)} – ${hora(cita.fin)}`],
        ...(alargar ? [['Duración', `${citaMin} → ${minutos} min`] as [string, string]] : []),
        ...sinCita.map((t) => ['Se suma', t.descripcion] as [string, string]),
      ],
      mensaje: 'Los procedimientos quedan en esta misma cita con la misma doctora.',
    });
    if (!ok) return;
    setAmpliando(true); setAviso(null);
    try { await alAmpliar(cita.id, sinCita.map((t) => t.id), minutos); }
    catch (e) { setAviso((e as Error).message); }
    finally { setAmpliando(false); }
  };
  const propio = arrastrando !== null && items.some((t) => t.id === arrastrando);
  const soltar = (e: DragEvent) => { e.preventDefault(); setEncima(false); const id = Number(e.dataTransfer.getData('text/plain')); if (id) alSoltar(id); };

  return (
    <motion.div ref={refCol} layout onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)} onDrop={soltar}
      animate={{ scale: encima && !propio ? 1.02 : 1 }}
      className={cx('flex w-[290px] shrink-0 snap-start flex-col overflow-hidden rounded-3xl bg-white ring-1 transition-shadow',
        encima && !propio ? 'shadow-xl shadow-brand/20 ring-2 ring-brand' : 'ring-line')}>
      <div className={cx('px-4 pb-3 pt-4', estado === 'agendada' ? 'bg-brand text-white' : estado === 'parcial' ? 'bg-warn-soft' : 'bg-canvas')}>
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-[15px] font-extrabold">{titulo}</h4>
          <span className={cx('text-sm font-extrabold', estado === 'agendada' ? 'text-white' : 'text-ink')}>{soles(total)}</span>
        </div>
        <p className={cx('mt-1 flex flex-wrap items-center gap-x-2 text-[11px] font-semibold', estado === 'agendada' ? 'text-white/85' : 'text-muted')}>
          <span className="flex items-center gap-1"><Clock className="size-3" /> {minutos} min</span>
          <span>· {items.length} procedimiento{items.length === 1 ? '' : 's'}</span>
        </p>
        {citas.map((c) => (
          <Link key={c.id} to={`/agenda?fecha=${diaDeCita(c.inicio)}&cita=${c.id}`} title="Ver esta cita en la agenda"
            className={cx('group mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold underline-offset-2 transition hover:underline',
              estado === 'agendada' ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-white text-warn hover:bg-warn-soft')}>
            <CalendarCheck className="size-3.5" /> {fCita.format(new Date(c.inicio))} · {hora(c.inicio)} · {c.doctor.split(' ').slice(0, 2).join(' ')}
            <ArrowRight className="size-3 transition group-hover:translate-x-0.5" />
          </Link>
        ))}
        {estado === 'parcial' && cita && (
          <div className="mt-3 rounded-2xl bg-white/80 p-2.5">
            <p className="text-[11px] font-bold text-warn">
              {alargar ? `La cita dura ${citaMin} min, la sesión necesita ${minutos} min` : `${sinCita.length} procedimiento${sinCita.length === 1 ? '' : 's'} aún fuera de la cita`}
            </p>
            {alargar && (
              <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <motion.span className="h-full bg-brand" initial={{ width: 0 }} animate={{ width: `${(citaMin / minutos) * 100}%` }} />
                <motion.span className="h-full border-l-2 border-white bg-warn" initial={{ width: 0 }} animate={{ width: `${((minutos - citaMin) / minutos) * 100}%` }} transition={{ delay: 0.2 }} />
              </div>
            )}
          </div>
        )}
      </div>

      <ul className="flex min-h-[90px] flex-1 flex-col gap-2 p-3">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <Ficha key={t.id} t={t} clinico={clinico} anterior={anterior} siguiente={siguiente} alEditar={alEditar}
              alMover={alMover} alQuitar={alQuitar} alPrecio={alPrecio} alArrastrar={alArrastrar} arrastrando={arrastrando === t.id} />
          ))}
        </AnimatePresence>
        {encima && !propio && <li className="grid h-14 place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand-soft/50 text-xs font-bold text-brand">Soltar aquí</li>}
        {alAgregar && (agregando
          ? <li><FormItem alGuardar={async (d) => { await alAgregar(d); setAgregando(false); }} alCancelar={() => setAgregando(false)} /></li>
          : <li><button type="button" onClick={() => setAgregando(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-line py-2.5 text-xs font-bold text-muted transition hover:border-brand hover:text-brand">
              <Plus className="size-4" /> Agregar procedimiento
            </button></li>)}
      </ul>

      {(sinCita.length > 0 || estado === 'parcial') && (
        <div className="space-y-2 border-t border-line p-3">
          {aviso && <p className="rounded-xl bg-danger-soft px-3 py-2 text-[11px] font-semibold text-danger">{aviso}</p>}
          {estado === 'parcial' && cita && ['en_consulta', 'atendida'].includes(cita.estado) && (
            <p className="rounded-xl bg-brand-soft px-3 py-2 text-[11px] font-semibold text-brand">Esta cita ya se está atendiendo: hazlo en la atención de hoy o agéndalo aparte.</p>
          )}
          {estado === 'parcial' && cita && alAmpliar && !['en_consulta', 'atendida'].includes(cita.estado) && (
            <Boton chico className="w-full" cargando={ampliando} onClick={ampliarCita}>
              <Clock className="size-3.5" /> {alargar ? `Alargar la cita a ${minutos} min` : sinCita.length === 1 ? 'Sumar a la cita' : `Sumar los ${sinCita.length} a la cita`}
            </Boton>
          )}
          {sinCita.length > 0 && (
            <Boton chico variante={cita ? 'secundario' : 'suave'} className="w-full" onClick={() => alAgendar(sinCita.map((t) => t.id))}>
              <CalendarPlus className="size-3.5" /> {cita ? 'Agendar aparte en otra cita' : 'Agendar esta sesión'}
            </Boton>
          )}
        </div>
      )}
    </motion.div>
  );
}

/** Un procedimiento: se arrastra; en el celular se mueve con las flechas. */
function Ficha({ t, clinico, anterior, siguiente, alMover, alQuitar, alPrecio, alArrastrar, arrastrando, alEditar }: {
  t: ItemPlan; clinico: boolean; anterior?: number; siguiente: number; arrastrando: boolean;
  alMover: (id: number, sesion: number | null) => void; alQuitar: (id: number) => void; alPrecio: (id: number, precio: number) => void; alArrastrar: (id: number | null) => void;
  alEditar: (id: number, d: DatosItem) => Promise<unknown>;
}) {
  const [editando, setEditando] = useState(false);
  const tipo = tipoDe(t);
  const p = pieza(t);
  const fijo = agendado(t);
  if (editando) {
    return (
      <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <FormItem inicial={{ descripcion: t.descripcion, pieza: t.pieza, precio: t.precio }} textoBoton="Guardar cambios"
          alGuardar={async (d) => { await alEditar(t.id, { descripcion: d.descripcion, pieza: d.pieza, precio: d.precio }); setEditando(false); }}
          alCancelar={() => setEditando(false)} />
      </motion.li>
    );
  }
  return (
    <motion.li layout layoutId={`plan-${t.id}`} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: arrastrando ? 0.4 : 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}>
      <div draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(t.id)); e.dataTransfer.effectAllowed = 'move'; alArrastrar(t.id); }}
        onDragEnd={() => alArrastrar(null)}
        className={cx('group relative cursor-grab rounded-2xl border bg-white p-2.5 transition hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing',
          fijo ? 'border-brand/30 bg-brand-soft/30' : 'border-line')}>
        <span className={cx('absolute inset-y-3 left-0 w-1 rounded-r-full', tipo.punto)} aria-hidden="true" />
        <div className="flex items-start gap-2.5 pl-1.5">
          {/* La pieza dental, como una ficha */}
          <span className={cx('grid h-10 w-9 shrink-0 place-items-center rounded-[10px_10px_14px_14px] text-[13px] font-extrabold', tipo.suave)} title={p ? `Pieza ${p}` : tipo.texto}>
            {p ?? <Sparkles className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold leading-snug">{nombre(t)}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <span>{tipo.texto}</span><span>·</span><span>{t.duracionMin} min</span>
            </p>
          </div>
          <GripVertical className="mt-1 hidden size-4 shrink-0 text-subtle opacity-0 transition group-hover:opacity-100 md:block" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-center justify-between gap-1 pl-1.5">
          <span className="text-[13px]"><Precio valor={t.precio} editable={clinico} alCambiar={(n) => alPrecio(t.id, n)} /></span>
          <span className="flex items-center gap-0.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100">
            {anterior !== undefined && <BotonIcono etiqueta="A la sesión anterior" onClick={() => alMover(t.id, anterior)}><ArrowLeft className="size-3.5" /></BotonIcono>}
            <BotonIcono etiqueta={t.sesion === null ? 'A una sesión nueva' : 'A la sesión siguiente'} onClick={() => alMover(t.id, siguiente)}>
              {t.sesion === null ? <Plus className="size-3.5" /> : <ArrowRight className="size-3.5" />}
            </BotonIcono>
            {clinico && <BotonIcono etiqueta="Editar" onClick={() => setEditando(true)}><Pencil className="size-3.5" /></BotonIcono>}
            {clinico && <BotonIcono etiqueta="Quitar del plan" peligro onClick={() => alQuitar(t.id)}><Trash2 className="size-3.5" /></BotonIcono>}
          </span>
        </div>
      </div>
    </motion.li>
  );
}

/** Columna al final: soltar aquí (o agregar a mano) crea una sesión nueva. */
function SesionNueva({ arrastrando, alSoltar, alAgregar }: { arrastrando: number | null; alSoltar: (id: number) => void; alAgregar?: (d: NuevoItem) => Promise<unknown> }) {
  const [encima, setEncima] = useState(false);
  const [agregando, setAgregando] = useState(false);
  if (agregando && alAgregar) {
    return (
      <div className="w-[290px] shrink-0 snap-start overflow-hidden rounded-3xl bg-white ring-2 ring-brand">
        <div className="bg-brand-soft px-4 py-3"><h4 className="text-[15px] font-extrabold text-brand">Sesión nueva</h4></div>
        <div className="p-3"><FormItem alGuardar={async (d) => { await alAgregar(d); setAgregando(false); }} alCancelar={() => setAgregando(false)} /></div>
      </div>
    );
  }
  return (
    <div onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
      onDrop={(e) => { e.preventDefault(); setEncima(false); const id = Number(e.dataTransfer.getData('text/plain')); if (id) alSoltar(id); }}
      className={cx('grid min-h-[200px] w-[220px] shrink-0 snap-start place-items-center rounded-3xl border-2 border-dashed p-6 text-center transition',
        encima ? 'border-brand bg-brand-soft text-brand' : arrastrando !== null ? 'border-brand/50 text-brand' : 'border-line text-subtle')}>
      <div>
        <motion.button type="button" disabled={!alAgregar} onClick={() => setAgregando(true)} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }}
          animate={{ rotate: encima ? 90 : 0, scale: encima ? 1.15 : 1 }} aria-label="Crear una sesión nueva"
          className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-white text-brand shadow-sm ring-1 ring-line">
          <Plus className="size-6" />
        </motion.button>
        <p className="text-[13px] font-bold text-ink">Sesión nueva</p>
        <p className="mt-1 text-[11px]">{alAgregar ? 'Haz clic para agregar un procedimiento, o arrastra uno aquí' : 'Arrastra aquí un procedimiento para crear otra sesión'}</p>
      </div>
    </div>
  );
}

// ───────── Agregar o editar un procedimiento a mano ─────────
export interface DatosItem { descripcion: string; pieza: string | null; precio: number }
export interface NuevoItem extends DatosItem { procedimientoId: number | null }

/** Formulario corto: busca en el catálogo o escribe libre; la pieza y el precio se ponen a mano. */
function FormItem({ inicial, textoBoton = 'Agregar', alGuardar, alCancelar }: {
  inicial?: DatosItem; textoBoton?: string; alGuardar: (d: NuevoItem) => Promise<void>; alCancelar: () => void;
}) {
  const catalogo = useQuery(consultas.procedimientos());
  const [texto, setTexto] = useState(inicial?.descripcion ?? '');
  const [procId, setProcId] = useState<number | null>(null);
  const [piezaTxt, setPieza] = useState(inicial?.pieza ?? '');
  const [precio, setPrecio] = useState(inicial ? String(inicial.precio) : '');
  const [abierto, setAbierto] = useState(!inicial);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const sugerencias = useMemo(() => {
    const q = texto.trim().toLowerCase();
    const activos = (catalogo.data ?? []).filter((c) => c.activo);
    return (q ? activos.filter((c) => c.nombre.toLowerCase().includes(q)) : activos).slice(0, 6);
  }, [catalogo.data, texto]);
  const elegir = (c: { id: number; nombre: string; precio: number }) => { setTexto(c.nombre); setProcId(c.id); setPrecio(String(c.precio)); setAbierto(false); };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(precio);
    if (texto.trim().length < 2) return setError('Escribe qué se hará');
    if (precio === '' || Number.isNaN(n) || n < 0) return setError('Pon el precio (puede ser 0)');
    setGuardando(true); setError(null);
    try { await alGuardar({ descripcion: texto.trim(), pieza: piezaTxt.trim() || null, precio: Math.round(n * 100) / 100, procedimientoId: procId }); }
    catch (err) { setError((err as Error).message); }
    finally { setGuardando(false); }
  };

  return (
    <form onSubmit={enviar} className="space-y-2.5 rounded-2xl bg-canvas p-3">
      <div className="relative">
        <label className="mb-1 block text-[11px] font-bold text-muted" htmlFor="fi-texto">¿Qué se hará?</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
          <input id="fi-texto" autoFocus value={texto} onChange={(e) => { setTexto(e.target.value); setProcId(null); setAbierto(true); setError(null); }}
            onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 150)} placeholder="Resina, limpieza, corona…" autoComplete="off"
            className={cx(CLASE_CAMPO, 'py-2 pl-8 text-[13px]')} />
        </div>
        <AnimatePresence>
          {abierto && sugerencias.length > 0 && (
            <motion.ul initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-xl bg-white py-1 shadow-xl ring-1 ring-line">
              {sugerencias.map((c) => (
                <li key={c.id}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(c)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-brand-soft">
                    <span className="min-w-0"><span className="block truncate font-semibold">{c.nombre}</span><span className="text-[11px] text-muted">{c.duracionMin} min</span></span>
                    <span className="shrink-0 font-bold">{soles(c.precio)}</span>
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
        {procId === null && texto.trim().length >= 2 && !inicial && <p className="mt-1 text-[11px] text-muted">Se agregará como procedimiento libre.</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] font-bold text-muted" htmlFor="fi-pieza">Pieza (opcional)</label>
          <input id="fi-pieza" value={piezaTxt} onChange={(e) => setPieza(e.target.value)} placeholder="36" inputMode="numeric" className={cx(CLASE_CAMPO, 'py-2 text-[13px]')} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-muted" htmlFor="fi-precio">Precio (S/)</label>
          <input id="fi-precio" value={precio} onChange={(e) => { setPrecio(e.target.value); setError(null); }} type="number" min="0" step="0.01" placeholder="150.00"
            className={cx(CLASE_CAMPO, 'py-2 text-[13px] font-bold')} />
        </div>
      </div>
      {error && <p className="text-xs font-semibold text-danger">{error}</p>}
      <div className="flex gap-2">
        <Boton chico type="submit" className="flex-1" cargando={guardando}><Check className="size-3.5" /> {textoBoton}</Boton>
        <Boton chico type="button" variante="secundario" onClick={alCancelar}>Cancelar</Boton>
      </div>
    </form>
  );
}

// ───────── Lo ya realizado, como línea de tiempo ─────────
function YaRealizado({ hechos }: { hechos: ItemPlan[] }) {
  const porDia = new Map<string, ItemPlan[]>();
  for (const t of [...hechos].sort((a, b) => (b.realizadoEn ?? '').localeCompare(a.realizadoEn ?? ''))) {
    const k = t.realizadoEn ? fechaCorta(t.realizadoEn) : 'Sin fecha';
    porDia.set(k, [...(porDia.get(k) ?? []), t]);
  }
  return (
    <Tarjeta titulo="Ya realizado" accion={<span className="text-xs font-semibold text-ok">{hechos.length} procedimiento{hechos.length === 1 ? '' : 's'}</span>}>
      <ol className="relative ml-3 space-y-5 border-l-2 border-ok/30 pl-6">
        {[...porDia].map(([dia, items]) => (
          <li key={dia} className="relative">
            <span className="absolute -left-[33px] top-0 grid size-5 place-items-center rounded-full bg-ok text-white ring-4 ring-white"><Check className="size-3" strokeWidth={3} /></span>
            <p className="mb-2 text-xs font-bold text-ok">{dia}</p>
            <ul className="flex flex-wrap gap-2">
              {items.map((t) => (
                <li key={t.id}>
                  <Link to={t.atencionId ? `/atenciones/${t.atencionId}` : '#'}
                    className="flex items-center gap-2 rounded-2xl bg-ok-soft/60 px-3 py-2 text-[13px] transition hover:bg-ok-soft">
                    {pieza(t) && <span className="grid h-7 w-6 place-items-center rounded-[8px_8px_11px_11px] bg-white text-[11px] font-extrabold text-ok">{pieza(t)}</span>}
                    <span className="font-semibold">{nombre(t)}</span>
                    <span className="font-bold text-ok">{soles(t.precio)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
}

function BotonIcono({ etiqueta, onClick, peligro, children }: { etiqueta: string; onClick: () => void; peligro?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={etiqueta} aria-label={etiqueta}
      className={cx('rounded-lg p-1.5 text-subtle transition hover:bg-canvas', peligro ? 'hover:text-danger' : 'hover:text-brand')}>
      {children}
    </button>
  );
}

/** Precio que el doctor puede ajustar con un clic. */
function Precio({ valor, editable, alCambiar }: { valor: number; editable: boolean; alCambiar: (n: number) => void }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(String(valor));
  if (!editable) return <span className="whitespace-nowrap font-bold">{soles(valor)}</span>;
  if (!editando) {
    return <button type="button" onClick={() => { setTexto(String(valor)); setEditando(true); }} title="Cambiar precio"
      className="whitespace-nowrap rounded px-1 font-bold hover:bg-canvas">{soles(valor)}</button>;
  }
  const terminar = () => { setEditando(false); const n = Number(texto); if (!Number.isNaN(n) && n >= 0 && n !== valor) alCambiar(n); };
  return (
    <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={terminar} onKeyDown={(e) => e.key === 'Enter' && terminar()}
      type="number" min="0" step="0.01" className="w-20 rounded border border-brand px-1 py-0.5 text-right text-xs font-bold outline-none" />
  );
}
