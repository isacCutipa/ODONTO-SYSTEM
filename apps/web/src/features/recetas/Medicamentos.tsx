import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Pill, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Insignia, Portal, Vacio } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import { cx } from '../../lib/formato';
import type { Medicamento, ProcedimientoCatalogo } from '../../lib/tipos';
import { CatalogoVacio } from './EditorReceta';
import { posologia } from './HojaReceta';

const GRUPOS = ['Antibiótico', 'Analgésico / antiinflamatorio', 'Antiséptico', 'Corticoide', 'Antifúngico', 'Otro'];
const FORMAS = ['Tableta', 'Cápsula', 'Tableta sublingual', 'Jarabe', 'Enjuague bucal', 'Gel', 'Ampolla'];
const FRECUENCIAS = ['cada 6 horas', 'cada 8 horas', 'cada 12 horas', 'cada 24 horas', 'si hay dolor'];
const DURACIONES = ['1 día', '2 días', '3 días', '5 días', '7 días', '10 días'];
const VIAS = ['Oral', 'Sublingual', 'Bucal', 'Tópica', 'Intramuscular'];
const ICONO_GRUPO: Record<string, string> = {
  'Antibiótico': 'bg-[#e4eafc] text-brand', 'Analgésico / antiinflamatorio': 'bg-coral-soft text-coral',
  'Antiséptico': 'bg-ok-soft text-ok', 'Corticoide': 'bg-warn-soft text-warn',
};

type Borrador = Omit<Medicamento, 'id'> & { id?: number };
const NUEVO: Borrador = { nombre: '', concentracion: '', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 8 horas', duracion: '3 días', cantidad: '', indicaciones: '', grupo: 'Analgésico / antiinflamatorio', alergeno: null, activo: true };

/** Catálogo de medicamentos: cada uno con su posología habitual, que luego se ajusta en cada receta. */
export function Medicamentos({ abrirNuevo, catalogo }: { abrirNuevo: number; catalogo: ProcedimientoCatalogo[] }) {
  const lista = useQuery(consultas.medicamentos());
  const [q, setQ] = useState('');
  const [editando, setEditando] = useState<Borrador | null>(null);
  const primera = useRef(abrirNuevo);
  useEffect(() => { if (abrirNuevo !== primera.current) setEditando({ ...NUEVO }); }, [abrirNuevo]);

  const filtrados = (lista.data ?? []).filter((m) => !q.trim() || `${m.nombre} ${m.grupo}`.toLowerCase().includes(q.trim().toLowerCase()));
  const grupos = [...new Set(filtrados.map((m) => m.grupo))].map((g) => ({ g, items: filtrados.filter((m) => m.grupo === g) }));
  const usadoEn = (id: number) => catalogo.filter((p) => p.activo && p.medicamentoIds.includes(id)).map((p) => p.nombre);

  return (
    <>
      <label className="relative w-full sm:w-72">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar medicamento…" className={cx(CLASE_CAMPO, 'pl-10')} />
      </label>
      {lista.isLoading ? <Cargando /> : !lista.data?.length ? <div className="max-w-xl"><CatalogoVacio /></div> : !grupos.length ? <Vacio>No hay medicamentos con ese nombre.</Vacio> : grupos.map(({ g, items }) => (
        <section key={g}>
          <h2 className="mb-2.5 text-[13px] font-bold uppercase tracking-wide text-subtle">{g}</h2>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((m) => {
              const en = usadoEn(m.id);
              return (
                <motion.button key={m.id} layout whileHover={{ y: -2 }} onClick={() => setEditando(m)}
                  className={cx('flex flex-col rounded-3xl vidrio p-4 text-left transition hover:shadow-md', !m.activo && 'opacity-50')}>
                  <div className="flex items-start gap-3">
                    <span className={cx('grid size-10 shrink-0 place-items-center rounded-2xl', ICONO_GRUPO[m.grupo] ?? 'bg-canvas text-muted')}><Pill className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold leading-tight">{m.nombre} <span className="font-semibold text-muted">{m.concentracion}</span></p>
                      <p className="text-xs text-muted">{m.forma}{m.cantidad && ` · ${m.cantidad}`}</p>
                    </div>
                    {m.alergeno && <Insignia tono="danger"><AlertTriangle className="size-3" /> {m.alergeno}</Insignia>}
                  </div>
                  <p className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-[12.5px]">{posologia({ ...m, medicamentoId: m.id }) || 'Sin posología'}</p>
                  {en.length > 0 && <p className="mt-2 text-[11px] text-muted">Se sugiere tras: {en.join(', ')}</p>}
                  {!m.activo && <p className="mt-2 text-[11px] font-semibold text-danger">Desactivado</p>}
                </motion.button>
              );
            })}
          </div>
        </section>
      ))}
      <AnimatePresence>{editando && <EditorMedicamento key={editando.id ?? 'nuevo'} inicial={editando} cerrar={() => setEditando(null)} />}</AnimatePresence>
    </>
  );
}

function EditorMedicamento({ inicial, cerrar }: { inicial: Borrador; cerrar: () => void }) {
  const cliente = useQueryClient();
  const [m, setM] = useState<Borrador>(inicial);
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setM((x) => ({ ...x, [k]: v }));
  const guardar = useMutation({
    mutationFn: () => {
      const { id, ...datos } = m;
      return id ? api(`/medicamentos/${id}`, { method: 'PATCH', body: datos }) : api('/medicamentos', { body: datos });
    },
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['medicamentos'] }); cerrar(); },
  });
  const err = guardar.error as ApiError | null;

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/35 p-4 backdrop-blur-[3px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
        <motion.div initial={{ y: 16, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl overflow-hidden rounded-[30px] bg-white shadow-2xl">
          <header className="flex items-center gap-3 border-b border-line px-7 py-4">
            <span className={cx('grid size-10 place-items-center rounded-2xl', ICONO_GRUPO[m.grupo] ?? 'bg-canvas text-muted')}><Pill className="size-5" /></span>
            <h2 className="flex-1 text-lg font-semibold tracking-[-0.02em]">{m.id ? `${m.nombre} ${m.concentracion}` : 'Nuevo medicamento'}</h2>
            <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-7 py-5">
            <div className="grid grid-cols-[1fr_140px] gap-3">
              <Texto e="Nombre genérico" v={m.nombre} c={(v) => set('nombre', v)} ph="Amoxicilina" />
              <Texto e="Concentración" v={m.concentracion} c={(v) => set('concentracion', v)} ph="500 mg" />
            </div>
            <Pastillas e="Grupo" ops={GRUPOS} v={m.grupo} c={(v) => set('grupo', v)} />
            <Pastillas e="Forma" ops={FORMAS} v={m.forma} c={(v) => set('forma', v)} />
            <div className="rounded-3xl bg-canvas/70 p-4">
              <p className="mb-3 text-[13px] font-bold">Posología habitual <span className="font-normal text-muted">(se puede cambiar en cada receta)</span></p>
              <div className="grid grid-cols-2 gap-3">
                <Texto e="Dosis" v={m.dosis} c={(v) => set('dosis', v)} ph="1 tableta" />
                <Texto e="Cantidad total" v={m.cantidad} c={(v) => set('cantidad', v)} ph="9 tabletas" />
              </div>
              <div className="mt-3 space-y-3">
                <Pastillas e="Frecuencia" ops={FRECUENCIAS} v={m.frecuencia} c={(v) => set('frecuencia', v)} />
                <Pastillas e="Duración" ops={DURACIONES} v={m.duracion} c={(v) => set('duracion', v)} />
                <Pastillas e="Vía" ops={VIAS} v={m.via} c={(v) => set('via', v)} />
              </div>
              <p className="mt-3 rounded-xl bg-white px-3 py-2 text-[13px]"><span className="text-muted">Así se lee: </span>{posologia({ ...m, medicamentoId: null }) || '—'}</p>
            </div>
            <Texto e="Indicaciones" v={m.indicaciones} c={(v) => set('indicaciones', v)} ph="Tomar después de las comidas" />
            <div className="grid grid-cols-2 gap-3">
              <Texto e="Avisar si el paciente es alérgico a…" v={m.alergeno ?? ''} c={(v) => set('alergeno', v || null)} ph="penicilina, aine…" />
              <label className="flex items-end gap-2 pb-2.5 text-[13px] font-semibold">
                <input type="checkbox" checked={m.activo} onChange={(e) => set('activo', e.target.checked)} className="size-4 accent-brand" /> Disponible para recetar
              </label>
            </div>
            {err && <Aviso>{err.errores?.map((x) => x.mensaje).join('. ') || err.message}</Aviso>}
          </div>
          <footer className="flex justify-end gap-2 border-t border-line bg-canvas/60 px-7 py-4">
            <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
            <Boton cargando={guardar.isPending} disabled={m.nombre.trim().length < 2} onClick={() => guardar.mutate()}>Guardar</Boton>
          </footer>
        </motion.div>
      </motion.div>
    </Portal>
  );
}

/** En el editor de un tratamiento: qué medicamentos se sugieren al recetar después de hacerlo. */
export function MedicamentosSugeridos({ ids, onChange }: { ids: number[]; onChange: (ids: number[]) => void }) {
  const lista = useQuery(consultas.medicamentos());
  const grupos = useMemo(() => {
    const activos = (lista.data ?? []).filter((m) => m.activo || ids.includes(m.id));
    return [...new Set(activos.map((m) => m.grupo))].map((g) => ({ g, items: activos.filter((m) => m.grupo === g) }));
  }, [lista.data, ids]);
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="mb-3 flex items-center gap-2">
        <Pill className="size-4 text-brand" />
        <span className="flex-1 text-sm font-bold">Al recetar después de este tratamiento, sugerir…</span>
        {ids.length > 0 && <span className="text-xs font-semibold text-muted">{ids.length} elegidos</span>}
      </div>
      <div className="space-y-2.5">
        {grupos.map(({ g, items }) => (
          <div key={g}>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-subtle">{g}</p>
            <div className="flex flex-wrap gap-1.5">
              {items.map((m) => {
                const si = ids.includes(m.id);
                return (
                  <button key={m.id} type="button" onClick={() => onChange(si ? ids.filter((x) => x !== m.id) : [...ids, m.id])}
                    className={cx('inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition',
                      si ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
                    {si && <Check className="size-3" />}{m.nombre} {m.concentracion}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Texto({ e, v, c, ph }: { e: string; v: string; c: (v: string) => void; ph?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{e}</span>
      <input value={v} onChange={(x) => c(x.target.value)} placeholder={ph} className={CLASE_CAMPO} />
    </label>
  );
}
function Pastillas({ e, ops, v, c }: { e: string; ops: string[]; v: string; c: (v: string) => void }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-semibold">{e}</span>
      <div className="flex flex-wrap gap-1.5">
        {[...ops, ...(v && !ops.includes(v) ? [v] : [])].map((o) => (
          <button key={o} type="button" onClick={() => c(o)}
            className={cx('rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition', v === o ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
