import type { TipoDocumento } from '../../lib/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, ChevronDown, FileText, Pill, Plus, Printer, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Aviso, Boton, CLASE_CAMPO, Portal } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { cx } from '../../lib/formato';
import type { ItemReceta, Medicamento, Receta } from '../../lib/tipos';
import { HojaReceta } from './HojaReceta';

const FRECUENCIAS = ['cada 6 horas', 'cada 8 horas', 'cada 12 horas', 'cada 24 horas', 'si hay dolor'];
const DURACIONES = ['1 día', '2 días', '3 días', '5 días', '7 días', '10 días'];
const VIAS = ['Oral', 'Sublingual', 'Bucal', 'Tópica'];
const INDICACIONES_RAPIDAS = [
  'Dieta blanda y fría las primeras 24 horas.', 'No escupir, no enjuagar fuerte ni usar sorbete por 24 horas.',
  'Compresas frías 20 minutos cada hora el primer día.', 'No fumar ni tomar alcohol por 72 horas.',
  'Morder la gasa 30 minutos.', 'Volver o llamar si hay sangrado abundante o fiebre.',
];

export const desdeMedicamento = (m: Medicamento): ItemReceta => ({
  medicamentoId: m.id, nombre: m.nombre, concentracion: m.concentracion, forma: m.forma, via: m.via,
  dosis: m.dosis, frecuencia: m.frecuencia, duracion: m.duracion, cantidad: m.cantidad, indicaciones: m.indicaciones,
});

/** "1 cápsula" cada 8 horas por 7 días → "21 cápsulas". Solo para unidades que se cuentan. */
function calcularCantidad(i: ItemReceta): string | null {
  const d = /^(\d+(?:[.,]\d+)?)\s*(c[aá]psula|tableta|comprimido|sobre)s?/i.exec(i.dosis.trim());
  const h = /cada\s+(\d+)\s*h/i.exec(i.frecuencia);
  const dias = /(\d+)\s*d[ií]a/i.exec(i.duracion);
  if (!d || !h || !dias) return null;
  const total = Math.ceil(Number(d[1].replace(',', '.')) * (24 / Number(h[1])) * Number(dias[1]));
  const unidad = d[2].toLowerCase();
  return `${total} ${total === 1 ? unidad : `${unidad}s`}`;
}

export interface ProcedimientoHecho { procedimientoId: number | null; descripcion: string; pieza: string | null }

/**
 * Editor de recetas: a la izquierda, lo sugerido por los tratamientos de la sesión y la posología
 * con un clic; a la derecha, la hoja tal como saldrá impresa, que se actualiza mientras escribes.
 */
export function EditorReceta({ paciente, atencionId, hechos, receta, cerrar, alGuardar }: {
  paciente: { id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; alergias: string | null };
  atencionId?: number | null;
  hechos: ProcedimientoHecho[];
  receta?: Receta | null;
  cerrar: () => void;
  alGuardar: (r: Receta, imprimir: boolean) => void;
}) {
  const { usuario } = useAuth();
  const meds = useQuery(consultas.medicamentos());
  const procs = useQuery(consultas.procedimientos());
  const clinica = useQuery(consultas.clinica());
  const perfil = useQuery(consultas.perfil());

  const [diagnostico, setDiagnostico] = useState(receta?.diagnostico ?? '');
  const [items, setItems] = useState<ItemReceta[]>(receta?.items ?? []);
  const [indicaciones, setIndicaciones] = useState(receta?.indicaciones ?? '');
  const [abierto, setAbierto] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState('');

  const lista = meds.data ?? [];
  const alergico = (m: Pick<Medicamento, 'alergeno'>) => !!m.alergeno && !!paciente.alergias?.toLowerCase().includes(m.alergeno.toLowerCase());
  const alternativa = (m: Medicamento) => lista.find((x) => x.activo && x.grupo === m.grupo && x.id !== m.id && !alergico(x));
  const yaEsta = (id: number) => items.some((i) => i.medicamentoId === id);

  // Sugerencias: lo que cada tratamiento de hoy suele llevar (sin repetir)
  const sugerencias = useMemo(() => {
    const vistos = new Set<number>();
    return hechos.map((h) => {
      const p = procs.data?.find((x) => x.id === h.procedimientoId);
      const ms = (p?.medicamentoIds ?? []).map((id) => lista.find((m) => m.id === id)).filter((m): m is Medicamento => !!m && m.activo)
        .filter((m) => (vistos.has(m.id) ? false : (vistos.add(m.id), true)));
      return { titulo: `${h.descripcion}${h.pieza ? ` · ${h.pieza}` : ''}`, meds: ms };
    }).filter((g) => g.meds.length);
  }, [hechos, procs.data, lista]);
  const todasSugeridas = sugerencias.flatMap((g) => g.meds).filter((m) => !yaEsta(m.id) && !alergico(m));

  const agregar = (m: Medicamento) => {
    if (yaEsta(m.id)) return;
    setItems((x) => [...x, desdeMedicamento(m)]);
    setAbierto(null);
  };
  const cambiar = (n: number, c: Partial<ItemReceta>, recalcular = false) => setItems((x) => x.map((i, j) => {
    if (j !== n) return i;
    const nuevo = { ...i, ...c };
    const cant = recalcular ? calcularCantidad(nuevo) : null;
    return cant ? { ...nuevo, cantidad: cant } : nuevo;
  }));
  const quitar = (n: number) => { setItems((x) => x.filter((_, j) => j !== n)); setAbierto(null); };
  const filtrados = busqueda.trim()
    ? lista.filter((m) => m.activo && `${m.nombre} ${m.grupo}`.toLowerCase().includes(busqueda.trim().toLowerCase())).slice(0, 6) : [];

  const guardar = useMutation({
    mutationFn: (_imprimir: boolean) => {
      const body = { pacienteId: paciente.id, atencionId: atencionId ?? null, diagnostico, items, indicaciones };
      return receta ? api<Receta>(`/recetas/${receta.id}`, { method: 'PATCH', body }) : api<Receta>('/recetas', { body });
    },
    onSuccess: (r, imprimir) => alGuardar(r, imprimir),
  });
  const err = guardar.error as ApiError | null;

  const doctor = receta?.doctor ?? {
    nombre: usuario!.nombre, especialidad: perfil.data?.especialidad ?? usuario!.especialidad, cop: perfil.data?.cop ?? null, color: usuario!.color,
  };

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 bg-ink/40 p-3 backdrop-blur-[3px] md:p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.div initial={{ y: 16, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          className="mx-auto grid h-full max-w-7xl grid-cols-1 overflow-hidden rounded-[30px] bg-canvas shadow-2xl lg:grid-cols-[470px_minmax(0,1fr)]">

          {/* ── Izquierda: armar la receta ── */}
          <div className="flex min-h-0 flex-col bg-white">
            <header className="flex items-center gap-3 border-b border-line px-6 py-4">
              <span className="grid size-10 place-items-center rounded-full bg-ink text-white"><Pill className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold tracking-[-0.02em]">{receta ? 'Editar receta' : 'Nueva receta'}</h2>
                <p className="truncate text-xs text-muted">{paciente.nombres} {paciente.apellidos}</p>
              </div>
              <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
            </header>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {paciente.alergias && (
                <div className="flex items-center gap-2 rounded-2xl bg-danger-soft px-4 py-2.5 text-[13px] font-semibold text-danger">
                  <AlertTriangle className="size-4 shrink-0" /> Alergia: {paciente.alergias}
                </div>
              )}

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Diagnóstico</span>
                <input value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Pericoronaritis de pieza 48" className={CLASE_CAMPO} />
              </label>

              {/* Sugeridos */}
              {sugerencias.length > 0 && (
                <section className="rounded-3xl bg-brand-soft/60 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Sparkles className="size-4 text-brand" />
                    <span className="flex-1 text-[13px] font-bold">Sugeridos por los tratamientos de hoy</span>
                    {todasSugeridas.length > 1 && (
                      <button onClick={() => setItems((x) => [...x, ...todasSugeridas.map(desdeMedicamento)])} className="text-xs font-semibold text-brand hover:underline">
                        Agregar todos
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {sugerencias.map((g) => (
                      <div key={g.titulo}>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{g.titulo}</p>
                        <div className="grid gap-1.5">
                          {g.meds.map((m) => <BotonMedicamento key={m.id} m={m} agregado={yaEsta(m.id)} alergia={alergico(m)} alternativa={alergico(m) ? alternativa(m) : undefined} alAgregar={agregar} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Sin catálogo o sin sugerencias: que igual se vean los medicamentos */}
              {meds.isSuccess && !lista.length ? (
                <CatalogoVacio />
              ) : !sugerencias.length && meds.isSuccess && (
                <section className="rounded-3xl bg-canvas/70 p-4">
                  <p className="mb-1 text-[13px] font-bold">Medicamentos del catálogo</p>
                  <p className="mb-3 text-xs text-muted">
                    {hechos.length ? 'Los tratamientos de hoy no tienen medicamentos sugeridos; elige aquí o configúralos en Tratamientos.'
                      : 'Cuando marques «Hecho hoy» en los procedimientos, aquí saldrá lo que suele recetarse. Mientras, elige del catálogo:'}
                  </p>
                  <div className="space-y-2.5">
                    {[...new Set(lista.filter((m) => m.activo).map((m) => m.grupo))].map((g) => (
                      <div key={g}>
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{g}</p>
                        <div className="grid gap-1.5">
                          {lista.filter((m) => m.activo && m.grupo === g).map((m) => (
                            <BotonMedicamento key={m.id} m={m} agregado={yaEsta(m.id)} alergia={alergico(m)} alternativa={alergico(m) ? alternativa(m) : undefined} alAgregar={agregar} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Buscar en el catálogo */}
              <div className="relative">
                <Search className="absolute left-3.5 top-[22px] size-4 -translate-y-1/2 text-subtle" />
                <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar otro medicamento…" className={cx(CLASE_CAMPO, 'pl-10')} />
                {filtrados.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {filtrados.map((m) => <ChipMedicamento key={m.id} m={m} agregado={yaEsta(m.id)} alergia={alergico(m)} alternativa={alergico(m) ? alternativa(m) : undefined}
                      alAgregar={(x) => { agregar(x); setBusqueda(''); }} />)}
                  </div>
                )}
              </div>

              {/* Medicamentos de la receta */}
              <section>
                <div className="mb-2 flex items-center">
                  <span className="flex-1 text-[13px] font-bold">En la receta ({items.length})</span>
                  <button onClick={() => { setItems((x) => [...x, { medicamentoId: null, nombre: '', concentracion: '', forma: '', via: 'Oral', dosis: '', frecuencia: '', duracion: '', cantidad: '', indicaciones: '' }]); setAbierto(items.length); }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><Plus className="size-3.5" /> Escribir uno a mano</button>
                </div>
                {!items.length && <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[13px] text-subtle">Toca un medicamento sugerido o búscalo para agregarlo.</p>}
                <div className="space-y-2">
                  <AnimatePresence initial={false}>
                    {items.map((i, n) => (
                      <motion.div key={n} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
                        className={cx('overflow-hidden rounded-2xl ring-1 ring-inset transition', abierto === n ? 'bg-white ring-brand shadow-md' : 'bg-canvas/70 ring-transparent')}>
                        <button type="button" onClick={() => setAbierto(abierto === n ? null : n)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-xs font-bold text-muted ring-1 ring-line">{n + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-bold">{i.nombre || 'Medicamento nuevo'} {i.concentracion}</span>
                            <span className="block truncate text-[11px] text-muted">{[i.dosis, i.frecuencia, i.duracion && `por ${i.duracion}`].filter(Boolean).join(' · ') || 'Sin posología'}</span>
                          </span>
                          {alergico({ alergeno: lista.find((m) => m.id === i.medicamentoId)?.alergeno ?? null }) && <AlertTriangle className="size-4 text-danger" />}
                          <ChevronDown className={cx('size-4 text-subtle transition', abierto === n && 'rotate-180')} />
                        </button>
                        <AnimatePresence initial={false}>
                          {abierto === n && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                              <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
                                <div className="grid grid-cols-[1fr_100px] gap-2">
                                  <Mini etiqueta="Medicamento" valor={i.nombre} onChange={(v) => cambiar(n, { nombre: v })} />
                                  <Mini etiqueta="Concentración" valor={i.concentracion} onChange={(v) => cambiar(n, { concentracion: v })} />
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                  <Mini etiqueta="Forma" valor={i.forma} onChange={(v) => cambiar(n, { forma: v })} />
                                  <Mini etiqueta="Dosis" valor={i.dosis} onChange={(v) => cambiar(n, { dosis: v }, true)} />
                                  <Mini etiqueta="Cantidad total" valor={i.cantidad} onChange={(v) => cambiar(n, { cantidad: v })} />
                                </div>
                                <Chips etiqueta="Frecuencia" opciones={FRECUENCIAS} valor={i.frecuencia} onChange={(v) => cambiar(n, { frecuencia: v }, true)} />
                                <Chips etiqueta="Duración" opciones={DURACIONES} valor={i.duracion} onChange={(v) => cambiar(n, { duracion: v }, true)} />
                                <Chips etiqueta="Vía" opciones={VIAS} valor={i.via} onChange={(v) => cambiar(n, { via: v })} />
                                <Mini etiqueta="Indicaciones" valor={i.indicaciones} onChange={(v) => cambiar(n, { indicaciones: v })} />
                                <div className="flex justify-end">
                                  <button onClick={() => quitar(n)} className="inline-flex items-center gap-1 text-xs font-semibold text-danger hover:underline"><Trash2 className="size-3.5" /> Quitar de la receta</button>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </section>

              {/* Indicaciones generales */}
              <section>
                <span className="mb-1.5 block text-[13px] font-bold">Indicaciones para el paciente</span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {INDICACIONES_RAPIDAS.map((x) => {
                    const puesta = indicaciones.includes(x);
                    return (
                      <button key={x} type="button" onClick={() => setIndicaciones((v) => (puesta ? v.replace(x, '').replace(/\n{2,}/g, '\n').trim() : `${v.trim()}${v.trim() ? '\n' : ''}${x}`))}
                        className={cx('rounded-full px-2.5 py-1 text-left text-[11px] font-semibold ring-1 ring-inset transition',
                          puesta ? 'bg-ink text-white ring-ink' : 'bg-white text-muted ring-line hover:text-ink')}>
                        {puesta && <Check className="mr-1 inline size-3" />}{x}
                      </button>
                    );
                  })}
                </div>
                <textarea value={indicaciones} onChange={(e) => setIndicaciones(e.target.value)} rows={3} placeholder="Escribe o toca las indicaciones de arriba" className={cx(CLASE_CAMPO, 'resize-y')} />
              </section>
              {err && <Aviso>{err.errores?.map((x) => x.mensaje).join('. ') || err.message}</Aviso>}
            </div>

            <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-6 sm:py-4">
              <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
              <span className="hidden flex-1 sm:block" />
              <Boton variante="secundario" disabled={!items.length} cargando={guardar.isPending && guardar.variables === false} onClick={() => guardar.mutate(false)}>
                <FileText className="size-4" /> Guardar
              </Boton>
              <Boton disabled={!items.length} cargando={guardar.isPending && guardar.variables === true} onClick={() => guardar.mutate(true)}>
                <Printer className="size-4" /> <span className="whitespace-nowrap">Guardar e imprimir</span>
              </Boton>
            </footer>
          </div>

          {/* ── Derecha: la hoja en vivo ── */}
          <div className="relative hidden min-h-0 overflow-y-auto lg:block">
            <span aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-80 rounded-full bg-[#a9b8f2]/50 blur-3xl" />
            <span aria-hidden className="pointer-events-none absolute -bottom-24 left-10 size-80 rounded-full bg-[#c4b6f4]/40 blur-3xl" />
            <div className="relative mx-auto max-w-[620px] px-8 py-8">
              <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wide text-subtle">Vista previa · así se imprime</p>
              <HojaReceta className="min-h-[760px]" seleccionado={abierto} alElegir={(n) => setAbierto(n)} d={{
                fecha: receta?.creadoEn ?? new Date().toISOString(), numero: receta?.id,
                clinica: clinica.data ?? null, doctor, paciente, diagnostico, items, indicaciones,
              }} />
            </div>
          </div>
        </motion.div>
      </motion.div>
    </Portal>
  );
}

const COLOR_GRUPO: Record<string, string> = {
  'Antibiótico': 'bg-brand-soft text-brand', 'Analgésico / antiinflamatorio': 'bg-coral-soft text-coral',
  'Antiséptico': 'bg-ok-soft text-ok', 'Corticoide': 'bg-warn-soft text-warn',
};

/** Botón grande de un toque: nombre, para qué es y cómo se toma; al tocarlo entra a la receta. */
function BotonMedicamento({ m, agregado, alergia, alternativa, alAgregar }: {
  m: Medicamento; agregado: boolean; alergia: boolean; alternativa?: Medicamento; alAgregar: (m: Medicamento) => void;
}) {
  if (alergia) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-danger-soft px-3 py-2.5 ring-1 ring-inset ring-danger/30">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-danger"><AlertTriangle className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-danger line-through decoration-danger/50">{m.nombre} {m.concentracion}</span>
          <span className="block text-[11px] font-semibold text-danger">El paciente es alérgico ({m.alergeno})</span>
        </span>
        {alternativa && (
          <button onClick={() => alAgregar(alternativa)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink ring-1 ring-line hover:ring-brand">
            Usar {alternativa.nombre} {alternativa.concentracion}
          </button>
        )}
      </div>
    );
  }
  return (
    <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => alAgregar(m)} disabled={agregado}
      className={cx('relative flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left ring-1 ring-inset transition',
        agregado ? 'bg-ok-soft ring-ok/40' : 'bg-white ring-line hover:shadow-md hover:ring-brand/50')}>
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', agregado ? 'bg-ok text-white' : COLOR_GRUPO[m.grupo] ?? 'bg-canvas text-muted')}>
        {agregado ? <Check className="size-4" strokeWidth={3} /> : <Pill className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-bold leading-tight">{m.nombre} <span className="font-semibold text-muted">{m.concentracion}</span></span>
        <span className="block truncate text-[11px] text-muted">{agregado ? 'En la receta' : [m.dosis, m.frecuencia, m.duracion && `por ${m.duracion}`].filter(Boolean).join(' · ') || m.forma}</span>
      </span>
      {!agregado && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold text-white"><Plus className="size-3" /> Agregar</span>}
    </motion.button>
  );
}

function ChipMedicamento({ m, agregado, alergia, alternativa, alAgregar }: {
  m: Medicamento; agregado: boolean; alergia: boolean; alternativa?: Medicamento; alAgregar: (m: Medicamento) => void;
}) {
  if (alergia) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger ring-1 ring-inset ring-danger/30">
        <AlertTriangle className="size-3.5" /> {m.nombre} {m.concentracion}: alérgico
        {alternativa && (
          <button onClick={() => alAgregar(alternativa)} className="rounded-full bg-white px-2 py-0.5 text-[11px] text-ink ring-1 ring-line hover:ring-brand">
            Usar {alternativa.nombre} {alternativa.concentracion}
          </button>
        )}
      </span>
    );
  }
  return (
    <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={() => alAgregar(m)} disabled={agregado}
      className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition',
        agregado ? 'bg-ok-soft text-ok ring-ok/30' : 'bg-white text-ink ring-line hover:ring-brand')}>
      {agregado ? <Check className="size-3.5" /> : <Plus className="size-3.5" />} {m.nombre} {m.concentracion}
      <span className="font-medium text-muted">· {m.grupo.split(' ')[0]}</span>
    </motion.button>
  );
}

function Mini({ etiqueta, valor, onChange }: { etiqueta: string; valor: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-muted">{etiqueta}</span>
      <input value={valor} onChange={(e) => onChange(e.target.value)} className={cx(CLASE_CAMPO, 'px-3 py-2 text-[13px]')} />
    </label>
  );
}

function Chips({ etiqueta, opciones, valor, onChange }: { etiqueta: string; opciones: string[]; valor: string; onChange: (v: string) => void }) {
  return (
    <div>
      <span className="mb-1 block text-[11px] font-semibold text-muted">{etiqueta}</span>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((o) => (
          <button key={o} type="button" onClick={() => onChange(o)}
            className={cx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset transition',
              valor === o ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
            {o}
          </button>
        ))}
        {valor && !opciones.includes(valor) && <span className="rounded-full bg-brand px-2.5 py-1 text-[11.5px] font-semibold text-white">{valor}</span>}
      </div>
    </div>
  );
}

/** Si el catálogo está vacío (base nueva o sin datos de prueba), se cargan los comunes con un clic. */
export function CatalogoVacio() {
  const cliente = useQueryClient();
  const cargar = useMutation({
    mutationFn: () => api<{ agregados: number }>('/medicamentos/basicos', { method: 'POST' }),
    onSuccess: () => ['medicamentos', 'procedimientos', 'catalogo'].forEach((k) => cliente.invalidateQueries({ queryKey: [k] })),
  });
  return (
    <section className="rounded-3xl border border-dashed border-brand/40 bg-brand-soft/50 p-5 text-center">
      <Pill className="mx-auto size-7 text-brand" />
      <p className="mt-2 text-sm font-bold">Aún no hay medicamentos en el catálogo</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted">Carga los de uso común en odontología (amoxicilina, ibuprofeno, clorhexidina…) con su posología habitual. Luego puedes editarlos en Tratamientos → Medicamentos.</p>
      <Boton chico className="mt-3" cargando={cargar.isPending} onClick={() => cargar.mutate()}><Sparkles className="size-3.5" /> Cargar medicamentos comunes</Boton>
      {cargar.error && <p className="mt-2 text-xs text-danger">{cargar.error.message}</p>}
    </section>
  );
}
