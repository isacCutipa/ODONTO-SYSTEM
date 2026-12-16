import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, FileSignature, Pill, Plus, Search, Sparkles, Stethoscope, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Pagina } from '../components/Layout';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Insignia, Portal, Vacio } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { consultas } from '../lib/consultas';
import { cx, soles } from '../lib/formato';
import { Medicamentos, MedicamentosSugeridos } from '../features/recetas/Medicamentos';
import { Plantillas } from '../features/consentimientos/Plantillas';
import { MiniEfecto } from '../features/odontograma/MiniEfecto';
import type { EfectoProcedimiento, GrupoPiezas, Hallazgo, ProcedimientoCatalogo, Regla } from '../lib/tipos';

// ───────── Textos ─────────
export const HALLAZGOS: { id: Hallazgo; texto: string; corto: string; color: string }[] = [
  { id: 'caries', texto: 'Caries', corto: 'caries', color: 'bg-danger' },
  { id: 'extraccion', texto: 'Extracción indicada', corto: 'extracción indicada', color: 'bg-danger' },
  { id: 'ausente', texto: 'Pieza ausente', corto: 'pieza ausente', color: 'bg-info' },
  { id: 'endodoncia', texto: 'Endodoncia sin corona', corto: 'endodoncia sin corona', color: 'bg-info' },
  { id: 'protesis_mala', texto: 'Prótesis en mal estado', corto: 'prótesis fija en mal estado', color: 'bg-danger' },
];
const GRUPOS: { id: GrupoPiezas; texto: string; frase: string }[] = [
  { id: 'todas', texto: 'Cualquier pieza', frase: 'cualquier pieza' },
  { id: 'anteriores', texto: 'Anteriores', frase: 'piezas anteriores (incisivos y caninos)' },
  { id: 'premolares', texto: 'Premolares', frase: 'premolares' },
  { id: 'molares', texto: 'Molares', frase: 'molares' },
  { id: 'terceras_molares', texto: 'Terceras molares', frase: 'terceras molares' },
  { id: 'temporales', texto: 'Dientes de leche', frase: 'dientes de leche' },
];
const EFECTOS: { id: EfectoProcedimiento | null; texto: string; detalle: string }[] = [
  { id: null, texto: 'Ninguno', detalle: 'No cambia el odontograma' },
  { id: 'restauracion', texto: 'Restauración', detalle: 'Las caras con caries pasan a restauradas' },
  { id: 'exodoncia', texto: 'Exodoncia', detalle: 'La pieza queda como ausente' },
  { id: 'endodoncia', texto: 'Endodoncia', detalle: 'Marca la endodoncia en la pieza' },
  { id: 'corona', texto: 'Corona', detalle: 'Marca la corona en la pieza' },
  { id: 'implante', texto: 'Implante', detalle: 'Marca el implante en la pieza' },
  { id: 'protesis', texto: 'Prótesis fija', detalle: 'El puente pasa a buen estado' },
];
const DURACIONES = [15, 20, 30, 45, 60, 90, 120];

/** "caries en 3 o más caras de molares" */
export function fraseRegla(r: Regla): string {
  const h = HALLAZGOS.find((x) => x.id === r.hallazgo)!;
  if (r.hallazgo === 'protesis_mala') return h.corto;
  const caras = r.hallazgo !== 'caries' ? '' : r.carasMin && r.carasMax
    ? (r.carasMin === r.carasMax ? ` en ${r.carasMin} cara${r.carasMin > 1 ? 's' : ''}` : ` en ${r.carasMin} a ${r.carasMax} caras`)
    : r.carasMin ? ` en ${r.carasMin} o más caras` : r.carasMax ? ` en hasta ${r.carasMax} cara${r.carasMax > 1 ? 's' : ''}` : '';
  const grupo = GRUPOS.find((g) => g.id === r.piezas)!;
  return `${h.corto}${caras}${r.piezas === 'todas' ? '' : ` en ${grupo.frase}`}`;
}

type Borrador = Omit<ProcedimientoCatalogo, 'id' | 'usos'> & { id?: number; usos?: number };
const NUEVO: Borrador = { nombre: '', categoria: 'Operatoria', precio: 0, precioPorPieza: false, duracionMin: 30, efecto: null, reglas: [], medicamentoIds: [], activo: true };

// ───────── Página ─────────
export function Tratamientos() {
  const lista = useQuery(consultas.catalogo());
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [verInactivos, setVerInactivos] = useState(false);
  const [editando, setEditando] = useState<Borrador | null>(null);
  const [vista, setVista] = useState<'tratamientos' | 'medicamentos' | 'consentimientos'>('tratamientos');
  const [nuevaPlantilla, setNuevaPlantilla] = useState(0);
  const [nuevoMed, setNuevoMed] = useState(0); // al cambiar, la vista de medicamentos abre el formulario vacío

  const categorias = useMemo(() => [...new Set((lista.data ?? []).map((p) => p.categoria))].sort(), [lista.data]);
  const filtrados = (lista.data ?? []).filter((p) =>
    (verInactivos || p.activo) && (!categoria || p.categoria === categoria)
    && (!q.trim() || p.nombre.toLowerCase().includes(q.trim().toLowerCase())));
  const grupos = categorias.map((c) => ({ c, items: filtrados.filter((p) => p.categoria === c) })).filter((g) => g.items.length);
  const conReglas = (lista.data ?? []).filter((p) => p.activo && p.reglas.length).length;

  return (
    <Pagina titulo="Tratamientos" subtitulo="El catálogo de la clínica: tratamientos, medicamentos, consentimientos y cuándo recomendarlos"
      acciones={vista === 'tratamientos'
        ? <Boton onClick={() => setEditando({ ...NUEVO, categoria: categoria ?? 'Operatoria' })}><Plus className="size-4" /> Nuevo tratamiento</Boton>
        : vista === 'medicamentos' ? <Boton onClick={() => setNuevoMed((n) => n + 1)}><Plus className="size-4" /> Nuevo medicamento</Boton>
          : <Boton onClick={() => setNuevaPlantilla((n) => n + 1)}><Plus className="size-4" /> Nueva plantilla</Boton>}>
      <div className="-mx-1 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-white/70 p-1 ring-1 ring-white">
        {(['tratamientos', 'medicamentos', 'consentimientos'] as const).map((v) => (
          <button key={v} onClick={() => setVista(v)} className="relative shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold md:px-5">
            {vista === v && <motion.span layoutId="vista-catalogo" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className={cx('relative flex items-center gap-2', vista === v ? 'text-white' : 'text-muted')}>
              {v === 'tratamientos' ? <><Stethoscope className="size-4" /> Tratamientos</> : v === 'medicamentos' ? <><Pill className="size-4" /> Medicamentos</> : <><FileSignature className="size-4" /> Consentimientos</>}
            </span>
          </button>
        ))}
      </div>
      {vista === 'consentimientos' ? <Plantillas abrirNueva={nuevaPlantilla} catalogo={lista.data ?? []} /> : vista === 'medicamentos' ? <Medicamentos abrirNuevo={nuevoMed} catalogo={lista.data ?? []} /> : <>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tratamiento…" className={cx(CLASE_CAMPO, 'pl-10')} />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {[null, ...categorias].map((c) => (
            <button key={c ?? 'todas'} onClick={() => setCategoria(c)}
              className={cx('rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition',
                categoria === c ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
              {c ?? 'Todas'}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} className="accent-brand" /> Ver desactivados
        </label>
      </div>

      <div className="flex items-center gap-3 rounded-3xl bg-brand-soft px-5 py-3 text-[13px] text-brand">
        <Sparkles className="size-4 shrink-0" />
        <span><b>{conReglas} tratamientos</b> se recomiendan solos al pulsar «Generar desde el odontograma» en el plan. Si dos reglas calzan, gana la más específica.</span>
      </div>

      {lista.isLoading ? <Cargando /> : !grupos.length ? <Vacio>No hay tratamientos con ese filtro.</Vacio> : grupos.map(({ c, items }) => (
        <section key={c}>
          <h2 className="mb-2.5 text-[13px] font-bold uppercase tracking-wide text-subtle">{c}</h2>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((p) => (
              <motion.button key={p.id} layout whileHover={{ y: -2 }} onClick={() => setEditando(p)}
                className={cx('flex flex-col rounded-3xl vidrio p-4 text-left transition hover:border-brand/50 hover:shadow-md', p.activo ? 'border-line' : 'border-dashed border-line opacity-60')}>
                <div className="flex items-start gap-3">
                  <span className="flex-1 text-[15px] font-bold leading-snug">{p.nombre}</span>
                  <span className="whitespace-nowrap text-[15px] font-extrabold">{soles(p.precio)}{p.precioPorPieza && <span className="text-xs font-semibold text-muted"> /pieza</span>}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Insignia><Clock className="size-3" /> {p.duracionMin} min</Insignia>
                  {p.efecto && <Insignia tono="info">{EFECTOS.find((e) => e.id === p.efecto)?.texto}</Insignia>}
                  {!p.activo && <Insignia tono="danger">Desactivado</Insignia>}
                  {p.usos > 0 && <Insignia>Usado {p.usos}×</Insignia>}
                </div>
                {p.reglas.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-line pt-2.5">
                    {p.reglas.map((r, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-xs text-muted">
                        <Sparkles className="mt-0.5 size-3 shrink-0 text-brand" /> Cuando hay {fraseRegla(r)}
                      </li>
                    ))}
                  </ul>
                )}
              </motion.button>
            ))}
          </div>
        </section>
      ))}

      </>}

      <AnimatePresence>
        {editando && <Editor key={editando.id ?? 'nuevo'} inicial={editando} categorias={categorias} cerrar={() => setEditando(null)} />}
      </AnimatePresence>
    </Pagina>
  );
}

// ───────── Editor ─────────
function Editor({ inicial, categorias, cerrar }: { inicial: Borrador; categorias: string[]; cerrar: () => void }) {
  const cliente = useQueryClient();
  const [p, setP] = useState<Borrador>(inicial);
  const [nuevaCat, setNuevaCat] = useState('');
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setP((x) => ({ ...x, [k]: v }));
  const setRegla = (i: number, r: Partial<Regla>) => set('reglas', p.reglas.map((x, j) => (j === i ? { ...x, ...r } : x)));

  const listo = () => { cliente.invalidateQueries({ queryKey: ['catalogo'] }); cliente.invalidateQueries({ queryKey: ['procedimientos'] }); };
  const guardar = useMutation({
    mutationFn: () => {
      const { id, usos, ...datos } = p; void usos;
      return id ? api(`/catalogo/${id}`, { method: 'PATCH', body: datos }) : api('/catalogo', { body: datos });
    },
    onSuccess: () => { listo(); cerrar(); },
  });
  const eliminar = useMutation({
    mutationFn: () => api<{ desactivado: boolean }>(`/catalogo/${p.id}`, { method: 'DELETE' }),
    onSuccess: () => { listo(); cerrar(); },
  });
  const [confirmar, setConfirmar] = useState(false);
  const error = (guardar.error ?? eliminar.error) as ApiError | null;
  const usado = (p.usos ?? 0) > 0;

  return (
    <Portal>
    <motion.div className="fixed inset-0 z-40 flex justify-end bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
      <motion.aside initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <header className="flex items-center gap-3 border-b border-line px-6 py-4">
          <h2 className="flex-1 text-lg font-bold">{p.id ? 'Editar tratamiento' : 'Nuevo tratamiento'}</h2>
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            <button type="button" role="switch" aria-checked={p.activo} onClick={() => set('activo', !p.activo)}
              className={cx('relative h-6 w-11 rounded-full transition', p.activo ? 'bg-ok' : 'bg-line')}>
              <motion.span layout className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow', p.activo ? 'right-0.5' : 'left-0.5')} />
            </button>
            {p.activo ? 'Activo' : 'Desactivado'}
          </label>
          <button onClick={cerrar} aria-label="Cerrar" className="rounded-lg p-1 text-muted hover:bg-canvas"><X className="size-5" /></button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold">Nombre</span>
            <input autoFocus value={p.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Resina compuesta" className={cx(CLASE_CAMPO, 'text-base font-semibold')} />
          </label>

          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">Categoría</span>
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([...categorias, p.categoria])].map((c) => (
                <Chip key={c} activo={p.categoria === c} onClick={() => set('categoria', c)}>{c}</Chip>
              ))}
              <input value={nuevaCat} onChange={(e) => setNuevaCat(e.target.value)} placeholder="+ Nueva"
                onKeyDown={(e) => { if (e.key === 'Enter' && nuevaCat.trim()) { e.preventDefault(); set('categoria', nuevaCat.trim()); setNuevaCat(''); } }}
                onBlur={() => { if (nuevaCat.trim()) { set('categoria', nuevaCat.trim()); setNuevaCat(''); } }}
                className="w-28 rounded-full border border-dashed border-line px-3 py-1 text-xs outline-none focus:border-brand" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Precio (S/)</span>
              <input value={p.precio} onChange={(e) => set('precio', Number(e.target.value))} type="number" min="0" step="0.01" className={cx(CLASE_CAMPO, 'font-bold')} />
              <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={p.precioPorPieza} onChange={(e) => set('precioPorPieza', e.target.checked)} className="accent-brand" />
                Precio por pieza (se multiplica, p. ej. en puentes)
              </label>
            </div>
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Duración</span>
              <div className="flex flex-wrap gap-1.5">
                {DURACIONES.map((d) => <Chip key={d} activo={p.duracionMin === d} onClick={() => set('duracionMin', d)}>{d} min</Chip>)}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">Al realizarlo, en el odontograma…</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {EFECTOS.map((e) => {
                const on = p.efecto === e.id;
                return (
                  <motion.button key={e.id ?? 'ninguno'} type="button" whileTap={{ scale: 0.97 }} onClick={() => set('efecto', e.id)}
                    className={cx('flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 ring-inset transition', e.id === 'protesis' && 'sm:col-span-2',
                      on ? 'bg-brand-soft ring-2 ring-brand' : 'bg-white ring-line hover:ring-subtle')}>
                    {/* Antes → después, con el mismo dibujo del odontograma */}
                    <span className={cx('shrink-0 rounded-xl px-2 py-1.5', on ? 'bg-white' : 'bg-canvas/70')}>
                      <MiniEfecto efecto={e.id} activo={on} />
                    </span>
                    <span className="min-w-0">
                      <span className={cx('block text-[13px] font-bold', on && 'text-brand')}>{e.texto}</span>
                      <span className="block text-[11px] leading-tight text-muted">{e.detalle}</span>
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Reglas */}
          <div className="rounded-2xl border border-brand/30 bg-brand-soft/40 p-4">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="size-4 text-brand" />
              <span className="flex-1 text-sm font-bold">Recomendar automáticamente cuando…</span>
            </div>
            {!p.reglas.length && <p className="mb-3 text-[13px] text-muted">Sin reglas: este tratamiento solo se agrega a mano.</p>}
            <div className="space-y-3">
              <AnimatePresence initial={false}>
                {p.reglas.map((r, i) => (
                  <motion.div key={i} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
                    className="space-y-2.5 rounded-xl bg-white p-3 shadow-sm ring-1 ring-line">
                    <div className="flex items-start gap-2">
                      <p className="flex-1 text-[13px] font-semibold">Cuando hay <span className="text-brand">{fraseRegla(r)}</span></p>
                      <button onClick={() => set('reglas', p.reglas.filter((_, j) => j !== i))} aria-label="Quitar regla" className="text-subtle hover:text-danger"><Trash2 className="size-4" /></button>
                    </div>
                    <Fila etiqueta="Hallazgo">
                      {HALLAZGOS.map((h) => (
                        <Chip key={h.id} activo={r.hallazgo === h.id} onClick={() => setRegla(i, { hallazgo: h.id, ...(h.id !== 'caries' && { carasMin: null, carasMax: null }) })}>
                          <span className={cx('size-2 rounded-full', h.color)} />{h.texto}
                        </Chip>
                      ))}
                    </Fila>
                    {r.hallazgo !== 'protesis_mala' && (
                      <Fila etiqueta="En">
                        {GRUPOS.map((g) => <Chip key={g.id} activo={r.piezas === g.id} onClick={() => setRegla(i, { piezas: g.id })}>{g.texto}</Chip>)}
                      </Fila>
                    )}
                    {r.hallazgo === 'caries' && (
                      <Fila etiqueta="Caras">
                        <Paso etiqueta="desde" valor={r.carasMin ?? null} alCambiar={(v) => setRegla(i, { carasMin: v })} />
                        <Paso etiqueta="hasta" valor={r.carasMax ?? null} alCambiar={(v) => setRegla(i, { carasMax: v })} />
                      </Fila>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <button onClick={() => set('reglas', [...p.reglas, { hallazgo: 'caries', piezas: 'todas' }])}
              className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
              <Plus className="size-4" /> Agregar regla
            </button>
          </div>

          {/* Medicamentos que se suelen recetar */}
          <MedicamentosSugeridos ids={p.medicamentoIds} onChange={(ids) => set('medicamentoIds', ids)} />
          {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
        </div>

        <footer className="flex items-center gap-2 border-t border-line px-6 py-4">
          {p.id && (
            <Boton variante="secundario" cargando={eliminar.isPending} onClick={() => (confirmar ? eliminar.mutate() : setConfirmar(true))}
              className={cx(confirmar && '!text-danger !ring-danger')}>
              <Trash2 className="size-4" /> {confirmar ? (usado ? 'Confirmar: desactivar' : 'Confirmar: eliminar') : 'Eliminar'}
            </Boton>
          )}
          {confirmar && <span className="text-xs text-muted">{usado ? `Se usó ${p.usos} veces: se desactiva, no se borra.` : 'No se usó nunca: se borra.'}</span>}
          <span className="flex-1" />
          <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
          <Boton cargando={guardar.isPending} disabled={p.nombre.trim().length < 2} onClick={() => guardar.mutate()}>Guardar</Boton>
        </footer>
      </motion.aside>
    </motion.div>
    </Portal>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition',
        activo ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
      {children}
    </button>
  );
}
function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-16 shrink-0 pt-1 text-[11px] font-bold uppercase tracking-wide text-subtle">{etiqueta}</span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
/** Selector de 1 a 5 caras, o "cualquiera". */
function Paso({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: number | null; alCambiar: (v: number | null) => void }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      {etiqueta}
      <span className="inline-flex rounded-full bg-canvas p-0.5">
        {[null, 1, 2, 3, 4, 5].map((n) => (
          <button key={n ?? 'x'} type="button" onClick={() => alCambiar(n)}
            className={cx('min-w-6 rounded-full px-1.5 py-0.5 text-xs font-bold', valor === n ? 'bg-brand text-white' : 'text-muted hover:text-ink')}>
            {n ?? '–'}
          </button>
        ))}
      </span>
    </span>
  );
}
