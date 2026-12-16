import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, FileSignature, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Portal } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import { cx } from '../../lib/formato';
import type { PlantillaConsentimiento, ProcedimientoCatalogo, RiesgoConsentimiento } from '../../lib/tipos';
import { PlantillasVacias } from './EditorConsentimiento';
import { RIESGO } from './modelo';

type Borrador = Omit<PlantillaConsentimiento, 'id'> & { id?: number };

/** Plantillas de consentimiento: la general y las específicas, con sus riesgos y los tratamientos que las piden. */
export function Plantillas({ abrirNueva, catalogo }: { abrirNueva: number; catalogo: ProcedimientoCatalogo[] }) {
  const lista = useQuery(consultas.plantillasConsentimiento());
  const [editando, setEditando] = useState<Borrador | null>(null);
  const primera = useRef(abrirNueva);
  const base = lista.data?.find((p) => p.tipo === 'general')?.texto ?? '';
  useEffect(() => {
    if (abrirNueva !== primera.current) setEditando({ nombre: '', tipo: 'especifico', riesgo: 'medio', procedimiento: '', riesgos: [], texto: base, procedimientoIds: [], activo: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNueva]);
  const nombreDe = (id: number) => catalogo.find((c) => c.id === id)?.nombre;

  if (lista.isLoading) return <Cargando />;
  if (!lista.data?.length) return <div className="max-w-xl"><PlantillasVacias /></div>;
  return (
    <>
      <p className="max-w-2xl text-sm text-muted">
        El <b className="text-ink">general</b> se firma una vez por paciente. Los <b className="text-ink">específicos</b> se piden antes de los tratamientos
        vinculados: si falta firmarlo, la atención muestra un aviso.
      </p>
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {lista.data.map((p) => (
          <motion.button key={p.id} layout whileHover={{ y: -2 }} onClick={() => setEditando(p)}
            className={cx('flex flex-col rounded-3xl vidrio p-4 text-left transition hover:shadow-md', !p.activo && 'opacity-50')}>
            <div className="flex items-start gap-3">
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-2xl', p.tipo === 'general' ? 'bg-brand-soft text-brand' : RIESGO[p.riesgo].clase)}>
                {p.tipo === 'general' ? <ShieldCheck className="size-5" /> : <AlertTriangle className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold leading-tight">{p.nombre}</p>
                <p className="truncate text-xs text-muted">{p.procedimiento}</p>
              </div>
              <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', RIESGO[p.riesgo].clase)}>{RIESGO[p.riesgo].texto}</span>
            </div>
            <p className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-[12px] text-muted">{p.riesgos.length} riesgos explicados</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {p.tipo === 'general' ? <span className="text-[11px] text-muted">Para la atención de rutina</span>
                : p.procedimientoIds.length ? p.procedimientoIds.map((id) => nombreDe(id) && (
                  <span key={id} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold ring-1 ring-line">{nombreDe(id)}</span>
                )) : <span className="text-[11px] font-semibold text-warn">Sin tratamientos vinculados</span>}
            </div>
            {!p.activo && <p className="mt-2 text-[11px] font-semibold text-danger">Desactivada</p>}
          </motion.button>
        ))}
      </div>
      <AnimatePresence>
        {editando && <EditorPlantilla key={editando.id ?? 'nueva'} inicial={editando} catalogo={catalogo} cerrar={() => setEditando(null)} />}
      </AnimatePresence>
    </>
  );
}

function EditorPlantilla({ inicial, catalogo, cerrar }: { inicial: Borrador; catalogo: ProcedimientoCatalogo[]; cerrar: () => void }) {
  const cliente = useQueryClient();
  const [p, setP] = useState<Borrador>(inicial);
  const [nuevo, setNuevo] = useState('');
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setP((x) => ({ ...x, [k]: v }));
  const guardar = useMutation({
    mutationFn: () => {
      const { id, ...datos } = p;
      return id ? api(`/consentimientos/plantillas/${id}`, { method: 'PATCH', body: datos }) : api('/consentimientos/plantillas', { body: datos });
    },
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['plantillas-consentimiento'] }); cerrar(); },
  });
  const err = guardar.error as ApiError | null;
  const agregar = () => {
    const r = nuevo.trim();
    if (r.length < 2) return;
    set('riesgos', [...p.riesgos, r]); setNuevo('');
  };
  const activos = catalogo.filter((c) => c.activo);
  const categorias = [...new Set(activos.map((c) => c.categoria))];

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/35 p-4 backdrop-blur-[3px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
        <motion.div initial={{ y: 16, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl overflow-hidden rounded-[30px] bg-white shadow-2xl">
          <header className="flex items-center gap-3 border-b border-line px-7 py-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-ink text-white"><FileSignature className="size-5" /></span>
            <h2 className="flex-1 text-lg font-semibold tracking-[-0.02em]">{p.id ? p.nombre : 'Nueva plantilla de consentimiento'}</h2>
            <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-7 py-5">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Nombre</span>
                <input value={p.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Cirugía periodontal" className={CLASE_CAMPO} />
              </label>
              <div>
                <span className="mb-1.5 block text-[13px] font-semibold">Tipo</span>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-canvas p-1">
                  {(['especifico', 'general'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => set('tipo', t)}
                      className={cx('rounded-full py-2 text-[13px] font-semibold', p.tipo === t ? 'bg-white shadow-sm' : 'text-muted')}>{t === 'general' ? 'General' : 'Específico'}</button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold">Nivel de riesgo</span>
              <div className="flex gap-1.5">
                {(['bajo', 'medio', 'alto'] as RiesgoConsentimiento[]).map((r) => (
                  <button key={r} type="button" onClick={() => set('riesgo', r)}
                    className={cx('flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset transition',
                      p.riesgo === r ? cx(RIESGO[r].clase, 'ring-current') : 'bg-white text-muted ring-line')}>
                    <span className={cx('size-2 rounded-full', RIESGO[r].punto)} /> {RIESGO[r].texto}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold">Cómo se nombra el procedimiento en el documento</span>
              <input value={p.procedimiento} onChange={(e) => set('procedimiento', e.target.value)} placeholder="exodoncia (extracción dental)" className={CLASE_CAMPO} />
              <span className="mt-1 block text-[11.5px] text-muted">Las piezas del plan se agregan solas: “… de la pieza 48”.</span>
            </label>

            <section className="rounded-3xl bg-canvas/70 p-4">
              <p className="mb-2.5 text-[13px] font-bold">Riesgos que se explican</p>
              <ul className="space-y-1.5">
                {p.riesgos.map((r, n) => (
                  <li key={n} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-1.5 ring-1 ring-line">
                    <input value={r} onChange={(e) => set('riesgos', p.riesgos.map((x, i) => (i === n ? e.target.value : x)))}
                      className="min-w-0 flex-1 bg-transparent py-1 text-[13px] outline-none" />
                    <button type="button" aria-label="Quitar" onClick={() => set('riesgos', p.riesgos.filter((_, i) => i !== n))} className="text-subtle hover:text-danger"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <input value={nuevo} onChange={(e) => setNuevo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), agregar())}
                  placeholder="Agregar un riesgo…" className={cx(CLASE_CAMPO, 'py-2 text-[13px]')} />
                <Boton chico variante="secundario" onClick={agregar}><Plus className="size-3.5" /></Boton>
              </div>
            </section>

            {p.tipo === 'especifico' && (
              <section>
                <p className="text-[13px] font-bold">Se pide antes de estos tratamientos</p>
                <p className="mb-2.5 text-[11.5px] text-muted">Si el paciente tiene alguno en su plan o en la cita, se avisa que falta firmarlo.</p>
                <div className="space-y-2.5">
                  {categorias.map((cat) => (
                    <div key={cat}>
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-subtle">{cat}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {activos.filter((c) => c.categoria === cat).map((c) => {
                          const on = p.procedimientoIds.includes(c.id);
                          return (
                            <button key={c.id} type="button" onClick={() => set('procedimientoIds', on ? p.procedimientoIds.filter((x) => x !== c.id) : [...p.procedimientoIds, c.id])}
                              className={cx('inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1 ring-inset transition',
                                on ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
                              {on && <Check className="size-3.5" strokeWidth={3} />} {c.nombre}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold">Texto legal</span>
              <textarea value={p.texto} onChange={(e) => set('texto', e.target.value)} rows={9} className={cx(CLASE_CAMPO, 'text-[12.5px] leading-relaxed')} />
              <span className="mt-1 block text-[11.5px] text-muted">El encabezado (nombre, DNI, doctor, Ley 26842) y las firmas se arman solos. Separa los párrafos con una línea en blanco.</span>
            </label>
            <label className="flex items-center gap-2 text-[13px] font-semibold">
              <input type="checkbox" checked={p.activo} onChange={(e) => set('activo', e.target.checked)} className="size-4 accent-brand" /> Activa
            </label>
            {err && <Aviso>{err.errores?.map((x) => x.mensaje).join('. ') || err.message}</Aviso>}
          </div>
          <footer className="flex justify-end gap-2 border-t border-line bg-canvas/60 px-7 py-4">
            <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
            <Boton cargando={guardar.isPending} disabled={p.nombre.trim().length < 2} onClick={() => guardar.mutate()}>Guardar</Boton>
          </footer>
        </motion.div>
      </motion.div>
    </Portal>
  );
}
