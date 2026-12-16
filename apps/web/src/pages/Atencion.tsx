import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarCheck, Stethoscope, Check, ChevronRight, CircleCheck, Lock, NotebookPen, Pill, Plus, Undo2, Wallet } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Pagina } from '../components/Layout';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Tarjeta } from '../components/ui';
import { Cobrar, type DatosPago } from '../features/cuenta/Cobrar';
import { estadoCuenta } from '../features/cuenta/CuentaPaciente';
import { useConfirmar } from '../lib/confirmar';
import { Diente } from '../features/odontograma/Diente';
import { piezaVacia, type Pieza } from '../features/odontograma/modelo';
import { ListaRecetas } from '../features/recetas/ListaRecetas';
import { AvisoConsentimientos } from '../features/consentimientos/ListaConsentimientos';
import { api, ApiError } from '../lib/api';
import { NOMBRE_METODO } from '../lib/atenciones';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { cx, fechaCorta, fechaLarga, hora, mediodia, soles } from '../lib/formato';
import type { Atencion as DatosAtencion, Procedimiento, Tratamiento } from '../lib/tipos';

type Cara = Tratamiento['caras'][number];
const CARAS: { id: Cara; texto: string }[] = [
  { id: 'o', texto: 'Oclusal' }, { id: 'v', texto: 'Vestibular' }, { id: 'l', texto: 'Lingual/Palatina' },
  { id: 'm', texto: 'Mesial' }, { id: 'd', texto: 'Distal' },
];

/** La atención y cómo guardar lo que devuelve cada acción (sirve a la ficha y a la pestaña Hoy). */
export function useAtencion(id: number | null) {
  const cliente = useQueryClient();
  const consulta = useQuery({ ...consultas.atencion(id ?? 0), enabled: !!id });
  // Cada acción devuelve la atención actualizada: se guarda directo en la caché
  const alActualizar = (datos: DatosAtencion) => {
    cliente.setQueryData(consultas.atencion(datos.id).queryKey, datos);
    for (const k of ['odontograma', 'protesis', 'tratamientos', 'plan', 'atenciones', 'instantaneas', 'odontograma-historial']) {
      cliente.invalidateQueries({ queryKey: [k, datos.pacienteId] });
    }
  };
  return { consulta, a: consulta.data, alActualizar };
}

/** La ruta /atenciones/:id ya no es otra pantalla: lleva a la ficha del paciente con esa atención. */
export function Atencion() {
  const id = Number(useParams().id);
  const { consulta } = useAtencion(id);
  if (consulta.error) return <Pagina titulo="Atención"><Aviso>{(consulta.error as ApiError).message}</Aviso></Pagina>;
  if (!consulta.data) return <Pagina titulo="Atención"><Cargando /></Pagina>;
  return <Navigate replace to={`/pacientes/${consulta.data.pacienteId}?atencion=${id}`} />;
}

/** Franja de la atención sobre las pestañas: en curso (con "Cerrar") o una pasada que se está mirando. */
export function BarraAtencion({ a, alActualizar, alCerrar, salir }: {
  a: DatosAtencion; alActualizar: (d: DatosAtencion) => void; alCerrar: () => void; salir: () => void;
}) {
  const { usuario } = useAuth();
  const abierta = a.estado === 'en_curso';
  return (
    <motion.section layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl px-4 py-3 md:gap-x-4 md:px-5', abierta ? 'bg-ink text-white' : 'vidrio')}>
      {abierta
        ? <span className="relative grid size-9 place-items-center rounded-full bg-white/10"><Stethoscope className="size-4" /><span className="absolute right-1 top-1 size-2 animate-pulse rounded-full bg-[#ff5a5a]" /></span>
        : <span className="grid size-9 place-items-center rounded-full bg-canvas text-muted"><Lock className="size-4" /></span>}
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-bold md:text-[14px]">{abierta ? `En curso desde las ${hora(a.inicio)}` : `Atención del ${fechaLarga(a.inicio).replace(/^\w+, /, '').toLowerCase()} · cerrada`}</p>
        <p className={cx('truncate text-[12px]', abierta ? 'text-white/60' : 'text-muted')}>{a.doctor.nombre}{a.cita && ` · Cita: ${a.cita.motivo}`}</p>
      </div>
      {abierta
        ? usuario!.rol !== 'recepcion' && <CerrarAtencion id={a.id} alActualizar={(d) => { alActualizar(d); alCerrar(); }} />
        : <Boton chico variante="secundario" onClick={salir}><ArrowLeft className="size-3.5" /> Volver a la ficha</Boton>}
    </motion.section>
  );
}

/** Pestaña "Hoy": lo que se hace en la sesión, la nota, la receta y el cobro. */
export function PanelHoy({ a, alActualizar }: { a: DatosAtencion; alActualizar: (d: DatosAtencion) => void }) {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  // Al entrar a Hoy se trae la atención de nuevo: el plan pudo cambiar en otra pestaña
  useEffect(() => { cliente.invalidateQueries({ queryKey: ['atencion', a.id] }); }, [cliente, a.id]);
  const clinico = usuario!.rol !== 'recepcion';
  const abierta = a.estado === 'en_curso';
  const editableClinico = clinico && abierta;
  const odontograma = useQuery(consultas.odontograma(a.pacienteId));
  const piezas = new Map((odontograma.data ?? []).map((p) => [p.pieza, p]));
  const dato = (n: number) => piezas.get(n) ?? piezaVacia(n);

  return (
    <div className="flex flex-col gap-6">
      <ResumenHoy a={a} />
      {/* Solo avisa: lo de esta sesión que pide consentimiento y aún no está firmado */}
      {abierta && (
        <AvisoConsentimientos paciente={a.paciente}
          items={[...a.realizados, ...a.pendientes.filter((t) => a.toca?.ids.includes(t.id))]
            .map((t) => ({ procedimientoId: t.procedimientoId, descripcion: t.descripcion, pieza: t.pieza }))} />
      )}
      {!clinico && (
        <Aviso tono="info">Desde recepción puedes registrar el pago. La parte clínica la completa el doctor.</Aviso>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Procedimientos a={a} editable={editableClinico} alActualizar={alActualizar} dato={dato} />
          <Tarjeta titulo="Cambios en el odontograma hoy" accion={a.cambios.length > 0 && <span className="text-xs font-semibold text-muted">{a.cambios.length} {a.cambios.length === 1 ? 'cambio' : 'cambios'}</span>}>
            {!a.cambios.length ? (
              <p className="text-sm text-muted">Aún no hay cambios. Los que hagas en la pestaña Odontograma, o los que generen los procedimientos, aparecerán aquí.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                <AnimatePresence initial={false}>
                  {Object.entries(agruparPorPieza(a.cambios)).map(([pieza, lista]) => (
                    <motion.li key={pieza} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                      className="flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
                      <MiniPieza n={Number(pieza)} dato={dato} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-brand">Pieza {pieza}</p>
                        <ul className="mt-0.5 space-y-0.5">
                          {lista.map((c) => (
                            <li key={c.id} className="text-[13px] leading-snug">
                              <span className="font-medium">{c.cambio}</span>
                              <span className="ml-1.5 text-[11px] text-subtle">{hora(c.fecha)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Tarjeta>
        </div>

        <div className="flex flex-col gap-6 xl:sticky xl:top-[100px]">
          <div id="hoy-evolucion" className="scroll-mt-28"><Evolucion a={a} editable={editableClinico} alActualizar={alActualizar} /></div>
          <div id="hoy-receta" className="scroll-mt-28">
            <ListaRecetas titulo="Receta" paciente={a.paciente} atencionId={a.id}
              hechos={(a.realizados.length ? a.realizados : a.pendientes.filter((t) => a.toca?.ids.includes(t.id)))
                .map((t) => ({ procedimientoId: t.procedimientoId, descripcion: t.descripcion, pieza: t.pieza }))} />
          </div>
          <div id="hoy-cobro" className="scroll-mt-28"><Cobro a={a} alActualizar={alActualizar} /></div>
        </div>
      </div>
    </div>
  );
}

function agruparPorPieza(cambios: DatosAtencion['cambios']) {
  const g: Record<string, DatosAtencion['cambios']> = {};
  for (const c of cambios) (g[c.pieza] ??= []).push(c);
  return g;
}

/** Número FDI de una pieza escrita como texto ("16"), o null si es varias piezas o no es válida. */
const piezaFdi = (texto: string | null) => {
  const n = Number(texto);
  return texto && /^\d\d$/.test(texto.trim()) && piezaValida(n) ? n : null;
};
const piezaValida = (n: number) => {
  const c = Math.floor(n / 10), p = n % 10;
  return (c >= 1 && c <= 4 && p >= 1 && p <= 8) || (c >= 5 && c <= 8 && p >= 1 && p <= 5);
};

/** El diente tal como está ahora en el odontograma, en chico; si no hay pieza, un ícono. */
function MiniPieza({ n, dato, tono = 'neutro' }: { n: number | null; dato: (n: number) => Pieza; tono?: 'neutro' | 'ok' | 'brand' }) {
  const fondo = { neutro: 'bg-canvas', ok: 'bg-ok-soft', brand: 'bg-white' }[tono];
  return (
    <span className={cx('grid size-12 shrink-0 place-items-center rounded-xl', fondo)}>
      {n ? <Diente dato={dato(n)} herramienta="seleccionar" seleccionada={false} editable={false} tamano={30} alPulsar={() => {}} soloDibujo />
        : <Stethoscope className="size-5 text-subtle" />}
    </span>
  );
}

/** Lo de hoy de un vistazo: qué ya está y qué falta antes de cerrar la atención. */
function ResumenHoy({ a }: { a: DatosAtencion }) {
  const recetas = useQuery(consultas.recetas(a.pacienteId));
  const nRecetas = (recetas.data ?? []).filter((r) => r.atencionId === a.id).length;
  const hoy = a.realizados.reduce((s, t) => s + t.precio, 0);
  const pagado = a.pagos.reduce((s, p) => s + p.monto, 0) + a.descuentoHoy;
  const falta = Math.max(0, Math.round((hoy - pagado) * 100) / 100);
  type Paso = { id: string; icono: typeof Stethoscope; titulo: string; detalle: string; estado: 'listo' | 'falta' | 'opcional' };
  const pasos: Paso[] = [
    { id: 'hoy-procedimientos', icono: Stethoscope, titulo: 'Procedimientos',
      detalle: a.realizados.length ? `${a.realizados.length} ${a.realizados.length === 1 ? 'hecho' : 'hechos'} · ${soles(hoy)}` : 'Marca lo que hiciste',
      estado: a.realizados.length ? 'listo' : 'falta' },
    { id: 'hoy-evolucion', icono: NotebookPen, titulo: 'Evolución', detalle: a.nota.trim() ? 'Escrita' : 'Falta escribir', estado: a.nota.trim() ? 'listo' : 'falta' },
    { id: 'hoy-receta', icono: Pill, titulo: 'Receta', detalle: nRecetas ? `${nRecetas} ${nRecetas === 1 ? 'receta' : 'recetas'}` : 'Si hace falta', estado: nRecetas ? 'listo' : 'opcional' },
    { id: 'hoy-cobro', icono: Wallet, titulo: 'Cobro',
      detalle: !hoy ? 'Nada que cobrar aún' : falta ? `Falta ${soles(falta)}` : 'Pagado',
      estado: !hoy ? 'opcional' : falta ? 'falta' : 'listo' },
  ];
  const listos = pasos.filter((p) => p.estado === 'listo').length;
  const ir = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <nav aria-label="Resumen de la atención de hoy" className="rounded-3xl bg-white p-2 ring-1 ring-line">
      <ol className="grid grid-cols-2 gap-1 lg:grid-cols-4">
        {pasos.map((p, i) => {
          const Icono = p.icono;
          return (
            <li key={p.id}>
              <button type="button" onClick={() => ir(p.id)}
                className="group flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition hover:bg-canvas sm:gap-3 sm:px-3 sm:py-2.5">
                <span className={cx('relative grid size-8 shrink-0 place-items-center rounded-full transition sm:size-10',
                  p.estado === 'listo' ? 'bg-ok text-white' : p.estado === 'falta' ? 'bg-warn-soft text-warn' : 'bg-canvas text-subtle')}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={p.estado} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>
                      {p.estado === 'listo' ? <Check className="size-5" strokeWidth={3} /> : <Icono className="size-[18px]" />}
                    </motion.span>
                  </AnimatePresence>
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-subtle">{i + 1}. {p.titulo}</span>
                  <span className={cx('block truncate text-sm font-bold', p.estado === 'listo' ? 'text-ok' : p.estado === 'falta' ? 'text-ink' : 'text-muted')}>{p.detalle}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mx-3 mb-1.5 mt-1 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden>
        <motion.div className="h-full rounded-full bg-ok" initial={false} animate={{ width: `${(listos / pasos.length) * 100}%` }} transition={{ type: 'spring', stiffness: 160, damping: 24 }} />
      </div>
    </nav>
  );
}

type Props = { a: DatosAtencion; editable: boolean; alActualizar: (d: DatosAtencion) => void };

// ───────── Procedimientos ─────────
function Procedimientos({ a, editable, alActualizar, dato }: Props & { dato: (n: number) => Pieza }) {
  const ruta = `/atenciones/${a.id}`;
  const cliente = useQueryClient();
  const alCambiar = (d: DatosAtencion) => { alActualizar(d); cliente.invalidateQueries({ queryKey: ['odontograma', a.pacienteId] }); };
  const realizar = useMutation({ mutationFn: (t: Tratamiento) => api<DatosAtencion>(`${ruta}/plan/${t.id}`, { method: 'POST' }), onSuccess: alCambiar });
  const confirmar = useConfirmar();
  const deshacer = useMutation({ mutationFn: (t: Tratamiento) => api<DatosAtencion>(`${ruta}/procedimientos/${t.id}`, { method: 'DELETE' }), onSuccess: alCambiar });
  const total = a.realizados.reduce((s, t) => s + t.precio, 0);
  const error = (realizar.error ?? deshacer.error) as ApiError | null;
  const toca = a.pendientes.filter((t) => a.toca?.ids.includes(t.id));
  const otros = a.pendientes.filter((t) => !a.toca?.ids.includes(t.id));

  const fila = (t: Tratamiento, resaltar: boolean) => (
    <motion.li key={t.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}
      className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl p-2.5 pr-3 text-[13px] sm:flex-nowrap', resaltar ? 'bg-brand-soft/70 ring-1 ring-brand/25' : 'bg-canvas')}>
      <MiniPieza n={piezaFdi(t.pieza)} dato={dato} tono={resaltar ? 'brand' : 'brand'} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{t.descripcion}</span>
        <span className="text-xs text-muted">{t.pieza ? `Pieza ${t.pieza}` : 'General'}{t.sesion ? ` · sesión ${t.sesion}` : ''}</span>
      </span>
      {/* En el celular el precio y el botón bajan a su propia línea */}
      <span className="flex basis-full items-center justify-end gap-3 sm:basis-auto">
        <span className="font-bold tabular-nums">{soles(t.precio)}</span>
        <Boton chico variante={resaltar ? 'primario' : 'suave'} cargando={realizar.isPending && realizar.variables?.id === t.id} onClick={() => realizar.mutate(t)}>
          <Check className="size-3.5" /> Hecho hoy
        </Boton>
      </span>
    </motion.li>
  );

  return (
    <div id="hoy-procedimientos" className="flex scroll-mt-28 flex-col gap-6">
      {/* Lo hecho hoy: lo primero que se ve */}
      <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-line">
        <header className="flex items-center gap-3 border-b border-line bg-ok-soft/60 px-6 py-4">
          <span className="grid size-9 place-items-center rounded-full bg-ok text-white"><CircleCheck className="size-5" /></span>
          <div className="flex-1">
            <h2 className="text-[17px] font-bold">Hecho hoy</h2>
            <p className="text-xs text-muted">{a.realizados.length ? `${a.realizados.length} ${a.realizados.length === 1 ? 'procedimiento' : 'procedimientos'}` : 'Aún no marcas nada'}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Total de hoy</p>
            <p className="text-xl font-extrabold tabular-nums">{soles(total)}</p>
          </div>
        </header>
        <div className="p-4">
          {!a.realizados.length ? (
            <p className="rounded-2xl border-2 border-dashed border-line px-4 py-6 text-center text-sm text-muted">
              {editable ? <>Cuando termines un procedimiento, pulsa <b className="text-ink">Hecho hoy</b> en la lista de abajo y aparecerá aquí.</> : 'No se registró ningún procedimiento.'}
            </p>
          ) : (
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {a.realizados.map((t) => (
                  <motion.li key={t.id} layout initial={{ opacity: 0, scale: 0.97, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }}
                    className="flex items-center gap-3 rounded-2xl bg-ok-soft/40 p-2.5 pr-3 text-[13px] ring-1 ring-ok/15">
                    <MiniPieza n={piezaFdi(t.pieza)} dato={dato} tono="ok" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold leading-snug">{t.descripcion}</span>
                      <span className="text-xs text-muted">{t.pieza ? `Pieza ${t.pieza}` : 'General'}</span>
                    </span>
                    <span className="font-bold tabular-nums">{soles(t.precio)}</span>
                    {editable && (
                      <button onClick={async () => { if (await confirmar({ tono: 'aviso', titulo: '¿Desmarcar este procedimiento?', textoBoton: 'Sí, desmarcar', detalle: [['Procedimiento', t.descripcion], ['Precio', soles(t.precio)]], mensaje: 'Vuelve al plan como pendiente y deja de sumar a la cuenta de hoy. El odontograma no se revierte solo.' })) deshacer.mutate(t); }} disabled={deshacer.isPending} title="Desmarcar: vuelve al plan como pendiente"
                        aria-label="Desmarcar" className="rounded-lg p-1.5 text-subtle hover:bg-white hover:text-danger"><Undo2 className="size-4" /></button>
                    )}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
          {editable && a.realizados.length > 0 && (
            <p className="mt-3 text-xs text-muted">Si desmarcas un procedimiento, vuelve al plan; el odontograma no se revierte solo, corrígelo en la pestaña Odontograma si hace falta.</p>
          )}
        </div>
      </section>

      {/* Lo que falta: la sesión que toca, el resto del plan y algo fuera del plan */}
      {editable && (
        <Tarjeta titulo="Por hacer" accion={a.pendientes.length > 0 && <span className="text-xs font-semibold text-muted">{a.pendientes.length} en el plan</span>}>
          <div className="space-y-4">
            {toca.length > 0 && (
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-brand"><CalendarCheck className="size-4" /> {a.toca!.etiqueta}</h3>
                <ul className="space-y-2"><AnimatePresence initial={false}>{toca.map((t) => fila(t, true))}</AnimatePresence></ul>
              </div>
            )}
            {otros.length > 0 && (toca.length > 0 ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink">
                  <ChevronRight className="size-4 transition group-open:rotate-90" /> Otros pendientes del plan ({otros.length})
                </summary>
                <ul className="mt-2 space-y-2"><AnimatePresence initial={false}>{otros.map((t) => fila(t, false))}</AnimatePresence></ul>
              </details>
            ) : (
              <div>
                <h3 className="mb-2 text-[13px] font-bold">Pendientes del plan de tratamiento</h3>
                <ul className="space-y-2"><AnimatePresence initial={false}>{otros.map((t) => fila(t, false))}</AnimatePresence></ul>
              </div>
            ))}
            {!a.pendientes.length && <p className="text-sm text-muted">No quedan pendientes en el plan.</p>}
          </div>
          {!a.realizados.length && <SoloEvaluacion a={a} alActualizar={alActualizar} />}
          <AgregarProcedimiento a={a} alActualizar={alCambiar} />
          {error && <div className="mt-3"><Aviso>{error.message}</Aviso></div>}
        </Tarjeta>
      )}
    </div>
  );
}

/**
 * Visita solo de evaluación (odontograma y plan, sin tratar nada hoy): un toque registra la consulta,
 * cobrada o sin costo, y la atención ya se puede cerrar.
 */
function SoloEvaluacion({ a, alActualizar }: { a: DatosAtencion; alActualizar: (d: DatosAtencion) => void }) {
  const catalogo = useQuery(consultas.procedimientos());
  const consulta = catalogo.data?.find((p) => /evaluaci|consulta/i.test(p.nombre)) ?? catalogo.data?.find((p) => p.categoria === 'Diagnóstico');
  const registrar = useMutation({
    mutationFn: (precio: number) => api<DatosAtencion>(`/atenciones/${a.id}/procedimientos`, {
      body: { procedimientoId: consulta!.id, pieza: null, caras: [], precio },
    }),
    onSuccess: alActualizar,
  });
  if (!consulta) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-canvas/70 px-4 py-3">
      <span className="min-w-0 flex-1 text-[13px]">
        <b className="font-semibold">¿Solo evaluación hoy?</b>{' '}
        <span className="text-muted">Odontograma y plan, el tratamiento otro día.</span>
      </span>
      <Boton chico cargando={registrar.isPending && registrar.variables !== 0} onClick={() => registrar.mutate(Number(consulta.precio))}>
        <Check className="size-3.5" /> Cobrar evaluación {soles(Number(consulta.precio))}
      </Boton>
      <Boton chico variante="secundario" cargando={registrar.isPending && registrar.variables === 0} onClick={() => registrar.mutate(0)}>Sin costo</Boton>
      {registrar.error && <p className="w-full text-xs text-danger">{registrar.error.message}</p>}
    </div>
  );
}

function AgregarProcedimiento({ a, alActualizar }: { a: DatosAtencion; alActualizar: (d: DatosAtencion) => void }) {
  const catalogo = useQuery(consultas.procedimientos());
  // Sin nada en el plan, el formulario ya viene abierto: es la única forma de registrar lo de hoy
  const vacio = !a.pendientes.length && !a.realizados.length;
  const [abierto, setAbierto] = useState(vacio);
  const [procId, setProcId] = useState<number | ''>('');
  const [pieza, setPieza] = useState('');
  const [caras, setCaras] = useState<Cara[]>([]);
  const [precio, setPrecio] = useState('');
  const proc: Procedimiento | undefined = catalogo.data?.find((p) => p.id === procId);

  const agregar = useMutation({
    mutationFn: () => api<DatosAtencion>(`/atenciones/${a.id}/procedimientos`, {
      body: { procedimientoId: procId, pieza: pieza.trim() || null, caras, precio: precio === '' ? null : Number(precio) },
    }),
    onSuccess: (d) => { alActualizar(d); setAbierto(false); setProcId(''); setPieza(''); setCaras([]); setPrecio(''); },
  });
  const enviar = (e: FormEvent) => { e.preventDefault(); agregar.mutate(); };

  if (!abierto) {
    return <Boton variante="secundario" chico className="mt-4" onClick={() => setAbierto(true)}><Plus className="size-3.5" /> Agregar algo que no estaba en el plan</Boton>;
  }
  return (
    <motion.form onSubmit={enviar} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
      className="mt-4 space-y-3 overflow-hidden rounded-xl border border-line p-4">
      {vacio && <p className="text-[13px] font-bold">¿Qué hiciste hoy? <span className="font-normal text-muted">Elige del catálogo: limpieza, resina, extracción…</span></p>}
      <div className="grid gap-3 sm:grid-cols-[1fr_110px_120px]">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">Procedimiento</span>
          <select required value={procId} onChange={(e) => { const p = catalogo.data?.find((x) => x.id === Number(e.target.value)); setProcId(p?.id ?? ''); setPrecio(p ? String(p.precio) : ''); setCaras([]); }}
            className={CLASE_CAMPO}>
            <option value="">Elige…</option>
            {catalogo.data?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">Pieza</span>
          <input value={pieza} onChange={(e) => setPieza(e.target.value)} placeholder="Ej.: 16" inputMode="numeric" maxLength={2}
            required={!!proc?.efecto && proc.efecto !== 'restauracion'} className={CLASE_CAMPO} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">Precio (S/)</span>
          <input value={precio} onChange={(e) => setPrecio(e.target.value)} type="number" min="0" step="0.01" className={CLASE_CAMPO} />
        </label>
      </div>
      {proc?.efecto === 'restauracion' && (
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold">Caras restauradas <span className="font-normal text-muted">(si no eliges, se toman las que tenían caries)</span></span>
          <div className="flex flex-wrap gap-1.5">
            {CARAS.filter((c) => c.id !== 'o' || !/^\d\d$/.test(pieza) || Number(pieza) % 10 > 3).map((c) => (
              <button key={c.id} type="button" aria-pressed={caras.includes(c.id)}
                onClick={() => setCaras((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                className={cx('rounded-lg px-2.5 py-1 text-xs font-semibold transition', caras.includes(c.id) ? 'bg-info text-white' : 'border border-line bg-white text-muted')}>
                {c.texto}
              </button>
            ))}
          </div>
        </div>
      )}
      {proc?.efecto && <p className="text-xs text-muted">Al registrarlo, el odontograma se actualiza solo ({TEXTO_EFECTO[proc.efecto]}).</p>}
      {agregar.error && <Aviso>{(agregar.error as ApiError).errores?.map((x) => x.mensaje).join('. ') || agregar.error.message}</Aviso>}
      <div className="flex justify-end gap-2">
        {!vacio && <Boton type="button" chico variante="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton>}
        <Boton type="submit" chico cargando={agregar.isPending}>Registrar como hecho hoy</Boton>
      </div>
    </motion.form>
  );
}

const TEXTO_EFECTO = {
  restauracion: 'las caries pasan a restauración', exodoncia: 'la pieza queda como ausente', endodoncia: 'se marca la endodoncia',
  corona: 'se marca la corona', implante: 'se marca el implante', protesis: 'la prótesis de esa pieza pasa a buen estado',
} as const;

// ───────── Evolución ─────────
function Evolucion({ a, editable, alActualizar }: Props) {
  const [nota, setNota] = useState(a.nota);
  const [indicaciones, setIndicaciones] = useState(a.indicaciones);
  // Solo se recargan al cambiar de atención: así guardar un campo no pisa lo que se escribe en el otro
  useEffect(() => { setNota(a.nota); setIndicaciones(a.indicaciones); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const guardar = useMutation({
    mutationFn: (cambio: { nota?: string; indicaciones?: string }) => api<DatosAtencion>(`/atenciones/${a.id}`, { method: 'PATCH', body: cambio }),
    onSuccess: alActualizar,
  });

  return (
    <Tarjeta titulo="Evolución" accion={
      <AnimatePresence mode="wait">
        {guardar.isPending ? <motion.span key="g" className="text-xs text-muted">Guardando…</motion.span>
          : guardar.isSuccess ? <motion.span key="ok" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs font-semibold text-ok">Guardado</motion.span> : null}
      </AnimatePresence>
    }>
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-semibold">Qué se hizo y hallazgos</span>
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} disabled={!editable} rows={4}
          onBlur={() => nota !== a.nota && guardar.mutate({ nota })} placeholder="Ej.: anestesia infiltrativa, remoción de caries…"
          className={`${CLASE_CAMPO} resize-y disabled:bg-canvas`} />
      </label>
      <label className="mt-3 block">
        <span className="mb-1.5 block text-[13px] font-semibold">Indicaciones al paciente</span>
        <textarea value={indicaciones} onChange={(e) => setIndicaciones(e.target.value)} disabled={!editable} rows={2}
          onBlur={() => indicaciones !== a.indicaciones && guardar.mutate({ indicaciones })} placeholder="Ej.: no comer en 2 horas…"
          className={`${CLASE_CAMPO} resize-y disabled:bg-canvas`} />
      </label>
      {guardar.error && <div className="mt-2"><Aviso>{guardar.error.message}</Aviso></div>}
    </Tarjeta>
  );
}

// ───────── Cobro ─────────
function Cobro({ a, alActualizar }: { a: DatosAtencion; alActualizar: (d: DatosAtencion) => void }) {
  const { cuenta } = a;
  const hoy = a.realizados.reduce((s, t) => s + t.precio, 0);
  const pagadoAqui = a.pagos.reduce((s, p) => s + p.monto, 0);
  const pendienteHoy = Math.max(0, Math.round((hoy - pagadoAqui - a.descuentoHoy) * 100) / 100);
  const cliente = useQueryClient();
  const pagar = useMutation({
    mutationFn: (d: DatosPago) => api<DatosAtencion>(`/atenciones/${a.id}/pagos`, { body: d }),
    onSuccess: (d) => {
      alActualizar(d);
      // La cuenta del paciente y la caja muestran este pago al instante
      cliente.invalidateQueries({ queryKey: ['caja'] });
      cliente.invalidateQueries({ queryKey: ['plan', a.pacienteId] });
    },
  });

  return (
    <Tarjeta titulo="Cobro" accion={<Wallet className="size-4 text-muted" />}>
      <dl className="space-y-1.5 text-[13px]">
        <Fila texto="Procedimientos de hoy" valor={soles(hoy)} />
        <Fila texto="Pagado en esta atención" valor={soles(pagadoAqui)} tono="ok" />
        {a.descuentoHoy > 0 && <Fila texto="Descuentos en esta atención" valor={`− ${soles(a.descuentoHoy)}`} tono="ok" />}
        <Fila texto={estadoCuenta(cuenta).texto} valor={soles(Math.abs(cuenta.saldo))} tono={estadoCuenta(cuenta).tono} fuerte />
        <Fila texto="Falta pagar (todo el tratamiento)" valor={soles(cuenta.pendientePlan)} />
        {cuenta.proximaCuota && (
          <Fila texto={`Cuota ${cuenta.proximaCuota.numero} · vence ${fechaCorta(mediodia(cuenta.proximaCuota.vence))}`} valor={soles(cuenta.proximaCuota.falta)}
            tono={cuenta.proximaCuota.vencida ? 'danger' : undefined} />
        )}
      </dl>

      <div className="mt-4 border-t border-line pt-4">
        {/* key: al registrar un pago el formulario vuelve a su estado inicial */}
        <Cobrar key={a.pagos.length} cuenta={cuenta} pendienteHoy={pendienteHoy}
          onPagar={(d) => pagar.mutate(d)} cargando={pagar.isPending} error={pagar.error} />
      </div>

      {a.pagos.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-line pt-3">
          <AnimatePresence initial={false}>
            {a.pagos.map((p) => (
              <motion.li key={p.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate text-muted">{hora(p.fecha)} · {NOMBRE_METODO[p.metodo]} · {p.concepto}</span>
                <span className="whitespace-nowrap font-bold text-ok">
                  + {soles(p.monto)}{p.descuento > 0 && <span className="ml-1 text-xs font-semibold text-muted">(desc. {soles(p.descuento)})</span>}
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Tarjeta>
  );
}

function Fila({ texto, valor, tono, fuerte }: { texto: string; valor: string; tono?: 'ok' | 'danger'; fuerte?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{texto}</dt>
      <dd className={cx(fuerte ? 'text-[15px] font-extrabold' : 'font-semibold', tono === 'ok' && 'text-ok', tono === 'danger' && 'text-danger')}>{valor}</dd>
    </div>
  );
}

// ───────── Cerrar ─────────
function CerrarAtencion({ id, alActualizar }: { id: number; alActualizar: (d: DatosAtencion) => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const clienteQ = useQueryClient();
  const cerrar = useMutation({
    mutationFn: () => api<DatosAtencion>(`/atenciones/${id}/cerrar`, { method: 'POST' }),
    onSuccess: (d) => { alActualizar(d); clienteQ.invalidateQueries({ queryKey: ['atencion', 'en-curso'] }); },
  });
  useEffect(() => {
    if (!confirmando) return;
    const t = setTimeout(() => setConfirmando(false), 5000);
    return () => clearTimeout(t);
  }, [confirmando]);

  return (
    <div className="relative">
      <Boton variante={confirmando ? 'primario' : 'secundario'} cargando={cerrar.isPending}
        onClick={() => (confirmando ? cerrar.mutate() : setConfirmando(true))}>
        <Lock className="size-4" /> {confirmando ? 'Confirmar: cerrar y firmar' : 'Cerrar atención'}
      </Boton>
      <AnimatePresence>
        {(confirmando || cerrar.error) && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={cx('absolute right-0 top-full z-20 mt-2 w-72 max-w-[80vw] rounded-xl border bg-white p-3 text-xs shadow-lg', cerrar.error ? 'border-danger text-danger' : 'border-line text-muted')}>
            {cerrar.error ? cerrar.error.message
              : 'Al cerrar, la parte clínica ya no se puede editar: la nota pasa a la historia y se guarda una copia del odontograma. Los pagos sí se pueden seguir registrando.'}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
