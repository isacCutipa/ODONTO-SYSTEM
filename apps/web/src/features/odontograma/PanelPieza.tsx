import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardPlus, MousePointerClick, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Boton, CLASE_CAMPO, Insignia } from '../../components/ui';
import { hallazgosDe, mejorPara } from '../../lib/recomendar';
import { api } from '../../lib/api';
import { consultas as cq } from '../../lib/consultas';
import { fechaCorta } from '../../lib/formato';
import { Diente } from './Diente';
import {
  AZUL, COLOR_PROTESIS, GRUPOS_SIGLAS, carasDePieza, NOMBRE_ESTADO, NOMBRE_SIGLA, ROJO, nombreCara, nombrePieza, recuadrosDe, siglasDe, tramo,
  type Cara, type Herramienta, type Pieza, type Protesis, type Sigla,
} from './modelo';

interface Props {
  pacienteId: number;
  dato: Pieza | null;
  herramienta: Herramienta;
  editable: boolean;
  alPulsar: (n: number, cara: Cara | null) => void;
  guardar: (p: Pieza) => void;
  puente?: Protesis;
  cambiarPuente: (p: Protesis) => void;
  quitarPuente: (p: Protesis) => void;
}
interface Cambio { id: number; cambio: string; fecha: string; usuario: string }

/** Detalle de la pieza seleccionada: vista ampliada, caras, nota e historial. */
export function PanelPieza({ pacienteId, dato, herramienta, editable, alPulsar, guardar, puente, cambiarPuente, quitarPuente }: Props) {
  return (
    <aside className="rounded-3xl vidrio p-5 xl:sticky xl:top-[100px]">
      <AnimatePresence mode="wait" initial={false}>
        {dato ? (
          <motion.div key={dato.pieza} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
            <Detalle pacienteId={pacienteId} dato={dato} herramienta={herramienta} editable={editable} alPulsar={alPulsar} guardar={guardar}
              puente={puente} cambiarPuente={cambiarPuente} quitarPuente={quitarPuente} />
          </motion.div>
        ) : (
          <motion.div key="vacio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-14 text-center">
            <motion.span animate={{ y: [0, -6, 0] }} transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className="mx-auto grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
              <MousePointerClick className="size-5" />
            </motion.span>
            <p className="mt-4 text-sm font-bold">Elige una pieza</p>
            <p className="mx-auto mt-1 max-w-[220px] text-[13px] text-muted">Pulsa un diente para ver sus caras, su nota y su historial de cambios.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

function Detalle({ pacienteId, dato, herramienta, editable, alPulsar, guardar, puente, cambiarPuente, quitarPuente }: Props & { dato: Pieza }) {
  const n = dato.pieza;
  const [nota, setNota] = useState(dato.nota ?? '');
  useEffect(() => setNota(dato.nota ?? ''), [dato.nota, n]);

  const historial = useQuery({
    queryKey: ['odontograma-historial', pacienteId, n],
    queryFn: () => api<Cambio[]>(`/pacientes/${pacienteId}/odontograma/historial?pieza=${n}`),
  });
  const guardarNota = () => { if (nota.trim() !== (dato.nota ?? '')) guardar({ ...dato, nota: nota.trim() || null }); };

  return (
    <>
      <p className="text-xs font-bold uppercase tracking-wide text-brand">Pieza {n}</p>
      <h3 className="text-[15px] font-bold leading-snug">{nombrePieza(n)}</h3>

      <div className="mt-4 flex items-center gap-4">
        <div className="shrink-0 rounded-2xl bg-canvas p-3">
          <Diente dato={dato} herramienta={herramienta} seleccionada={false} editable={editable} alPulsar={alPulsar} tamano={104} soloDibujo />
        </div>
        <ul className="flex-1 space-y-1.5 text-[13px]">
          {carasDePieza(n).map((cara) => {
            const marca = dato.caras[cara];
            return (
              <li key={cara} className="flex items-center justify-between gap-2">
                <span className="text-muted">{nombreCara(cara, n)}</span>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={marca ?? 'sana'} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.12 }}>
                    {marca ? <Insignia tono={marca === 'caries' ? 'danger' : 'info'}>{marca === 'caries' ? 'Caries' : 'Restauración'}</Insignia>
                      : <span className="text-xs text-subtle">Sana</span>}
                  </motion.span>
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </div>

      {dato.estado && (
        <p className="mt-3"><Insignia tono={dato.estado === 'extraccion' ? 'danger' : 'info'}>{NOMBRE_ESTADO[dato.estado]}</Insignia></p>
      )}

      <Siglas dato={dato} editable={editable} guardar={guardar} />

      <AnimatePresence initial={false}>
        {puente && (
          <motion.div key={puente.id} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="mt-3 rounded-xl border-2 p-3" style={{ borderColor: COLOR_PROTESIS[puente.estado] }}>
            <p className="text-[13px] font-bold">Prótesis parcial fija</p>
            <p className="text-xs text-muted">
              Piezas {tramo(puente.inicio, puente.fin)?.join(', ')} · {puente.estado === 'bueno' ? 'buen estado' : 'mal estado'}
            </p>
            {editable && (
              <div className="mt-2 flex gap-2">
                <Boton chico variante="secundario" className="flex-1"
                  onClick={() => cambiarPuente({ ...puente, estado: puente.estado === 'bueno' ? 'malo' : 'bueno' })}>
                  <span className="size-2.5 rounded-full" style={{ background: COLOR_PROTESIS[puente.estado === 'bueno' ? 'malo' : 'bueno'] }} />
                  Marcar en {puente.estado === 'bueno' ? 'mal' : 'buen'} estado
                </Boton>
                <Boton chico variante="secundario" onClick={() => quitarPuente(puente)} aria-label="Quitar prótesis" title="Quitar prótesis">
                  <Trash2 className="size-3.5" />
                </Boton>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <label className="mt-4 block">
        <span className="mb-1.5 block text-[13px] font-semibold">Nota de la pieza</span>
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} onBlur={guardarNota} disabled={!editable} rows={2} maxLength={500}
          placeholder={editable ? 'Ej.: sensibilidad al frío, material usado…' : 'Sin nota'} className={`${CLASE_CAMPO} resize-none disabled:bg-canvas`} />
      </label>

      {editable && <AgregarAlPlan pacienteId={pacienteId} dato={dato} />}

      <h4 className="mt-5 text-[13px] font-bold">Historial de cambios</h4>
      <ul className="mt-2 max-h-44 space-y-2.5 overflow-y-auto pr-1">
        {historial.data?.length === 0 && <li className="text-xs text-subtle">Aún no hay cambios registrados.</li>}
        <AnimatePresence initial={false}>
          {historial.data?.map((h) => (
            <motion.li key={h.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="border-l-2 border-brand-soft pl-2.5 text-xs">
              <p className="font-semibold">{h.cambio}</p>
              <p className="text-muted">{fechaCorta(h.fecha)} · {h.usuario}</p>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </>
  );
}

const colorDe = (c: Sigla['color']) => (c === 'rojo' ? ROJO : AZUL);

/** Siglas del recuadro de la pieza (NTS 188-MINSA): elegir de la lista o escribir otra. */
function Siglas({ dato, editable, guardar }: { dato: Pieza; editable: boolean; guardar: (p: Pieza) => void }) {
  const max = recuadrosDe(dato.pieza);
  const propias = dato.siglas ?? [];
  const { siglas, deducidas } = siglasDe(dato);
  const [abierto, setAbierto] = useState(false);
  const [libre, setLibre] = useState('');
  useEffect(() => { setAbierto(false); setLibre(''); }, [dato.pieza]);
  const lleno = propias.length >= max;
  const poner = (nuevas: Sigla[]) => guardar({ ...dato, siglas: nuevas });
  const agregar = (s: Sigla) => {
    if (lleno || propias.some((x) => x.texto === s.texto)) return;
    poner([...propias, s]);
    if (propias.length + 1 >= max) setAbierto(false);
  };

  if (!editable && siglas.length === 0) return null;
  return (
    <section className="mt-4">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold">Siglas del recuadro</span>
        <span className="text-[11px] text-subtle">{max === 1 ? '1 recuadro' : `${max} recuadros`}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {siglas.map((s, i) => (
          <span key={s.texto + i} className="inline-flex items-center gap-1 rounded-lg border bg-white py-0.5 pl-2 pr-1 text-xs font-extrabold"
            style={{ color: colorDe(s.color), borderColor: colorDe(s.color) }} title={NOMBRE_SIGLA.get(s.texto) ?? s.texto}>
            {s.texto}
            {deducidas ? <span className="px-1 text-[10px] font-medium text-subtle">auto</span> : editable && (
              <>
                <button type="button" title={s.color === 'rojo' ? 'Pasar a buen estado (azul)' : 'Pasar a mal estado (rojo)'}
                  onClick={() => poner(propias.map((x, j) => (j === i ? { ...x, color: x.color === 'rojo' ? 'azul' : 'rojo' } : x)))}
                  className="size-3 rounded-full ring-2 ring-white" style={{ background: colorDe(s.color === 'rojo' ? 'azul' : 'rojo') }} />
                <button type="button" aria-label={`Quitar ${s.texto}`} onClick={() => poner(propias.filter((_, j) => j !== i))}
                  className="grid size-4 place-items-center rounded text-subtle hover:bg-canvas hover:text-ink"><X className="size-3" /></button>
              </>
            )}
          </span>
        ))}
        {editable && !lleno && (
          <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-line px-2 py-0.5 text-xs font-semibold text-muted hover:border-brand hover:text-brand">
            <Plus className="size-3" /> Sigla
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {abierto && editable && !lleno && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-2 space-y-2 rounded-xl bg-canvas p-2.5">
              {GRUPOS_SIGLAS.map((g) => (
                <div key={g.titulo}>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-subtle">{g.titulo}</p>
                  <div className="flex flex-wrap gap-1">
                    {g.siglas.map(([t, nombre]) => (
                      <button key={t} type="button" title={nombre} onClick={() => agregar({ texto: t, color: g.color })}
                        disabled={propias.some((x) => x.texto === t)}
                        className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-extrabold shadow-sm ring-1 ring-line transition hover:ring-brand disabled:opacity-40"
                        style={{ color: colorDe(g.color) }}>{t}</button>
                    ))}
                  </div>
                </div>
              ))}
              <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const t = libre.trim().toUpperCase(); if (t) { agregar({ texto: t, color: 'azul' }); setLibre(''); } }}>
                <input value={libre} onChange={(e) => setLibre(e.target.value)} maxLength={6} placeholder="Otra sigla"
                  className={`${CLASE_CAMPO} !py-1 text-xs uppercase`} />
                <Boton type="submit" chico variante="secundario">Poner</Boton>
              </form>
              <p className="text-[11px] text-subtle">Azul: buen estado · Rojo: mal estado. Pulsa el punto de color para cambiarlo.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Agrega la pieza al plan con un procedimiento del catálogo, propuesto según lo marcado en ella. */
function AgregarAlPlan({ pacienteId, dato }: { pacienteId: number; dato: Pieza }) {
  const cliente = useQueryClient();
  const catalogo = useQuery(cq.procedimientos());
  const [abierto, setAbierto] = useState(false);
  const [procId, setProcId] = useState<number | ''>('');
  const [precio, setPrecio] = useState('');
  useEffect(() => setAbierto(false), [dato.pieza]);

  const conCaries = (Object.keys(dato.caras) as Cara[]).filter((c) => dato.caras[c] === 'caries');
  const proc = catalogo.data?.find((p) => p.id === procId);
  // Sugerencia según las reglas del catálogo (módulo Tratamientos)
  const sugerido = () => {
    const h = hallazgosDe(dato)[0];
    return h && catalogo.data ? mejorPara(catalogo.data, h.hallazgo, dato.pieza, h.caras.length) : undefined;
  };
  const abrir = () => { const p = sugerido(); setProcId(p?.id ?? ''); setPrecio(p ? String(p.precio) : ''); setAbierto(true); };

  const agregar = useMutation({
    mutationFn: () => {
      const caras = proc?.efecto === 'restauracion' ? conCaries : [];
      const descripcion = caras.length ? `${proc!.nombre} (${caras.map((c) => nombreCara(c, dato.pieza).toLowerCase()).join(', ')})` : proc!.nombre;
      return api(`/pacientes/${pacienteId}/tratamientos`, {
        body: { procedimientoId: proc!.id, caras, pieza: String(dato.pieza), descripcion, precio: Number(precio) || 0, fase: 1 },
      });
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['tratamientos', pacienteId] });
      cliente.invalidateQueries({ queryKey: ['plan', pacienteId] });
      cliente.invalidateQueries({ queryKey: ['atencion'] });
      cliente.invalidateQueries({ queryKey: ['atenciones', pacienteId] });
      setAbierto(false);
    },
  });
  const enviar = (e: FormEvent) => { e.preventDefault(); agregar.mutate(); };

  return (
    <div className="mt-3">
      {!abierto ? (
        <Boton variante="suave" chico className="w-full !py-2" onClick={abrir}>
          <ClipboardPlus className="size-3.5" /> Agregar al plan de tratamiento
        </Boton>
      ) : (
        <motion.form onSubmit={enviar} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-2 overflow-hidden rounded-xl bg-canvas p-3">
          <select required value={procId} autoFocus className={CLASE_CAMPO}
            onChange={(e) => { const p = catalogo.data?.find((x) => x.id === Number(e.target.value)); setProcId(p?.id ?? ''); setPrecio(p ? String(p.precio) : ''); }}>
            <option value="">Elige el procedimiento…</option>
            {catalogo.data?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          {proc?.efecto === 'restauracion' && conCaries.length > 0 && (
            <p className="text-xs text-muted">Caras: {conCaries.map((c) => nombreCara(c, dato.pieza)).join(', ')}</p>
          )}
          <div className="flex gap-2">
            <input value={precio} onChange={(e) => setPrecio(e.target.value)} type="number" min="0" step="0.01" placeholder="Precio S/" className={CLASE_CAMPO} />
            <Boton type="submit" chico cargando={agregar.isPending}>Agregar</Boton>
            <Boton type="button" chico variante="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton>
          </div>
          {agregar.error && <p className="text-xs font-medium text-danger">{agregar.error.message}</p>}
        </motion.form>
      )}
    </div>
  );
}
