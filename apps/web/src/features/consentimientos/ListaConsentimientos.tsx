import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle, Ban, Camera, Check, CheckCircle2, Clock, FileSignature, Image, Plus, Printer, ShieldCheck, X,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Boton, Cargando, CLASE_CAMPO, Portal, Tarjeta, Vacio } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import { cx, fechaCorta } from '../../lib/formato';
import type { Consentimiento, ConsentimientoResumen } from '../../lib/tipos';
import { EditorConsentimiento, type PacienteConsentimiento } from './EditorConsentimiento';
import { comprimirFoto, estadoDe, faltantes, RIESGO, type ItemConProcedimiento } from './modelo';

export const abrirConsentimiento = (id: number, imprimir = false) => window.open(`/imprimir/consentimiento/${id}${imprimir ? '?imprimir=1' : ''}`, '_blank');

/** Abre el editor y, al guardar, refresca la lista (y abre la hoja si se pidió imprimir). */
function useEditor(pacienteId: number) {
  const cliente = useQueryClient();
  const [editor, setEditor] = useState<{ plantillaId: number | null } | null>(null);
  const alGuardar = (c: Consentimiento, imprimir: boolean) => {
    cliente.invalidateQueries({ queryKey: ['consentimientos', pacienteId] });
    cliente.setQueryData(consultas.consentimiento(c.id).queryKey, c);
    setEditor(null);
    if (imprimir) abrirConsentimiento(c.id, true);
  };
  return { editor, abrir: (plantillaId: number | null = null) => setEditor({ plantillaId }), cerrar: () => setEditor(null), alGuardar };
}

/**
 * Aviso de lo que falta firmar: el general si nunca se firmó y el específico de cada tratamiento riesgoso.
 * Solo avisa; no bloquea la atención.
 */
export function AvisoConsentimientos({ paciente, items, className }: { paciente: PacienteConsentimiento; items: ItemConProcedimiento[]; className?: string }) {
  const plantillas = useQuery(consultas.plantillasConsentimiento());
  const lista = useQuery(consultas.consentimientos(paciente.id));
  const { editor, abrir, cerrar, alGuardar } = useEditor(paciente.id);
  if (!plantillas.data || !lista.data) return null;
  const falta = faltantes(plantillas.data, lista.data, items);
  if (!falta.length) return null;

  return (
    <motion.section initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      className={cx('rounded-3xl bg-warn-soft px-5 py-4 ring-1 ring-warn/25', className)}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn text-white"><FileSignature className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-warn">{falta.length === 1 ? 'Falta un consentimiento firmado' : `Faltan ${falta.length} consentimientos firmados`}</p>
          <ul className="mt-2 space-y-2">
            {falta.map((f) => (
              <li key={f.plantilla.id} className="flex flex-wrap items-center gap-2.5 rounded-2xl bg-white/80 px-3.5 py-2.5">
                <span className={cx('size-2 shrink-0 rounded-full', RIESGO[f.plantilla.riesgo].punto)} />
                <span className="min-w-[170px] flex-1">
                  <span className="block text-[13px] font-bold">{f.plantilla.tipo === 'general' ? 'Consentimiento general' : f.plantilla.nombre}</span>
                  <span className="block truncate text-[11.5px] text-muted">
                    {f.pendiente ? `Impreso el ${fechaCorta(f.pendiente.creadoEn)}: falta que lo firme`
                      : f.motivos.length ? f.motivos.map((m) => `${m.descripcion}${m.pieza ? ` · ${m.pieza}` : ''}`).join(', ')
                        : 'Se firma una vez, para la atención de rutina'}
                  </span>
                </span>
                {f.pendiente ? <PendienteAcciones c={f.pendiente} /> : (
                  <Boton chico onClick={() => abrir(f.plantilla.id)}><Printer className="size-3.5" /> Preparar e imprimir</Boton>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <AnimatePresence>
        {editor && (
          <EditorConsentimiento paciente={paciente} items={items} plantillaInicial={editor.plantillaId}
            sugeridas={falta.map((f) => f.plantilla.id)} cerrar={cerrar} alGuardar={alGuardar} />
        )}
      </AnimatePresence>
    </motion.section>
  );
}

const ESTADO = {
  firmado: { texto: 'Firmado', icono: CheckCircle2, clase: 'bg-ok-soft text-ok' },
  pendiente: { texto: 'Impreso · falta firmar', icono: Clock, clase: 'bg-warn-soft text-warn' },
  revocado: { texto: 'Revocado', icono: Ban, clase: 'bg-canvas text-muted' },
};

/** Consentimientos del paciente: firmar después, subir la foto de la hoja firmada, imprimir y revocar. */
export function ListaConsentimientos({ paciente, items }: { paciente: PacienteConsentimiento; items: ItemConProcedimiento[] }) {
  const lista = useQuery(consultas.consentimientos(paciente.id));
  const plantillas = useQuery(consultas.plantillasConsentimiento());
  const { editor, abrir, cerrar, alGuardar } = useEditor(paciente.id);
  const [revocar, setRevocar] = useState<ConsentimientoResumen | null>(null);
  const [foto, setFoto] = useState<number | null>(null);
  const sugeridas = plantillas.data && lista.data ? faltantes(plantillas.data, lista.data, items).map((f) => f.plantilla.id) : [];

  return (
    <div className="space-y-5">
      <AvisoConsentimientos paciente={paciente} items={items} />
      <Tarjeta titulo="Consentimientos informados" accion={<Boton chico onClick={() => abrir(sugeridas[0] ?? null)}><Plus className="size-3.5" /> Nuevo consentimiento</Boton>}>
        {lista.isLoading ? <Cargando /> : !lista.data?.length ? (
          <Vacio>Aún no tiene consentimientos. El general se firma una vez; los específicos, antes de cada tratamiento de riesgo.</Vacio>
        ) : (
          <ul className="space-y-2.5">
            <AnimatePresence initial={false}>
              {lista.data.map((c) => (
                <FilaConsentimiento key={c.id} c={c} paciente={paciente}
                  alRevocar={() => setRevocar(c)} alVerFoto={() => setFoto(c.id)} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Tarjeta>
      <AnimatePresence>
        {editor && (
          <EditorConsentimiento paciente={paciente} items={items} plantillaInicial={editor.plantillaId}
            sugeridas={sugeridas} cerrar={cerrar} alGuardar={alGuardar} />
        )}
        {revocar && <Revocar c={revocar} paciente={paciente} cerrar={() => setRevocar(null)} />}
        {foto && <VerFoto id={foto} cerrar={() => setFoto(null)} />}
      </AnimatePresence>
    </div>
  );
}

function FilaConsentimiento({ c, paciente, alRevocar, alVerFoto }: {
  c: ConsentimientoResumen; paciente: PacienteConsentimiento; alRevocar: () => void; alVerFoto: () => void;
}) {
  const cliente = useQueryClient();
  const archivo = useRef<HTMLInputElement>(null);
  const estado = estadoDe(c);
  const E = ESTADO[estado];
  const actualizar = useMutation({
    mutationFn: (body: { foto?: string; enPapel?: boolean }) => api<Consentimiento>(`/consentimientos/${c.id}/firma`, { method: 'PATCH', body }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['consentimientos', paciente.id] });
      cliente.setQueryData(consultas.consentimiento(r.id).queryKey, r);
    },
  });
  const subir = async (f: File | undefined) => {
    if (!f) return;
    actualizar.mutate({ foto: await comprimirFoto(f) });
  };

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      className={cx('rounded-2xl bg-white/80 p-4 ring-1 ring-white', estado === 'revocado' && 'opacity-70')}>
      <div className="flex items-start gap-3">
        <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', c.tipo === 'general' ? 'bg-brand-soft text-brand' : RIESGO[c.riesgo].clase)}>
          {c.tipo === 'general' ? <ShieldCheck className="size-5" /> : <AlertTriangle className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14px] font-bold">{c.titulo}</p>
            <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold', E.clase)}><E.icono className="size-3" /> {E.texto}</span>
          </div>
          <p className="truncate text-xs text-muted">{c.procedimiento}</p>
          <p className="mt-1 text-[11.5px] text-muted">
            {fechaCorta(c.creadoEn)} · {c.doctor.nombre}
            {c.representante && ` · firma ${c.representante.parentesco.toLowerCase() || 'familiar'}: ${c.representante.nombre}`}
            {estado === 'firmado' && ` · firmado ${c.firmadoEn ? fechaCorta(c.firmadoEn) : ''}${c.conFoto ? ' · con foto de la hoja' : ''}`}
            {estado === 'revocado' && ` · revocado el ${fechaCorta(c.revocadoEn!)} por ${c.revocadoPor}`}
          </p>
        </div>
      </div>
      <input ref={archivo} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="mt-3 flex flex-wrap justify-end gap-1.5">
        {estado === 'pendiente' && (
          <>
            <Boton chico variante="secundario" onClick={() => actualizar.mutate({ enPapel: true })} cargando={actualizar.isPending && !!actualizar.variables?.enPapel}>
              <Check className="size-3.5" /> Ya firmó
            </Boton>
          </>
        )}
        {estado !== 'revocado' && !c.conFoto && (
          <Boton chico variante="secundario" onClick={() => archivo.current?.click()} cargando={actualizar.isPending && !!actualizar.variables?.foto}>
            <Camera className="size-3.5" /> Foto de la hoja firmada
          </Boton>
        )}
        {c.conFoto && <Boton chico variante="secundario" onClick={alVerFoto}><Image className="size-3.5" /> Ver foto</Boton>}
        {estado === 'firmado' && <Boton chico variante="secundario" onClick={alRevocar}><Ban className="size-3.5" /> Revocar</Boton>}
        <Boton chico onClick={() => abrirConsentimiento(c.id, true)}><Printer className="size-3.5" /> {estado === 'pendiente' ? 'Reimprimir' : 'PDF / imprimir'}</Boton>
      </div>
      {actualizar.error && <p className="mt-2 text-right text-xs text-danger">{actualizar.error.message}</p>}
    </motion.li>
  );
}

function Modal({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
        <motion.div initial={{ y: 14, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }} onClick={(e) => e.stopPropagation()}
          className="max-h-full w-full max-w-lg overflow-y-auto rounded-[28px] bg-white p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{titulo}</h2>
            <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
          </div>
          {children}
        </motion.div>
      </motion.div>
    </Portal>
  );
}

function Revocar({ c, paciente, cerrar }: { c: ConsentimientoResumen; paciente: PacienteConsentimiento; cerrar: () => void }) {
  const cliente = useQueryClient();
  const [nombre, setNombre] = useState(c.representante?.nombre ?? `${paciente.nombres} ${paciente.apellidos}`);
  const revocar = useMutation({
    mutationFn: () => api<Consentimiento>(`/consentimientos/${c.id}/revocar`, { body: { nombre } }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['consentimientos', c.pacienteId] });
      cliente.setQueryData(consultas.consentimiento(r.id).queryKey, r);
      cerrar();
      abrirConsentimiento(r.id, true);
    },
  });
  return (
    <Modal titulo="Revocar consentimiento" cerrar={cerrar}>
      <p className="text-[13px] text-muted">
        El paciente (o su representante) retira su consentimiento para <b className="text-ink">{c.procedimiento}</b>. Queda registrado con la fecha de hoy
        y se abre la hoja con la sección de revocatoria llena para que firme y ponga su huella.
      </p>
      <label className="mt-4 block">
        <span className="mb-1.5 block text-[13px] font-semibold">Quién revoca</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} className={CLASE_CAMPO} />
      </label>
      {revocar.error && <p className="mt-2 text-xs text-danger">{(revocar.error as ApiError).message}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
        <Boton cargando={revocar.isPending} disabled={nombre.trim().length < 3} onClick={() => revocar.mutate()}><Ban className="size-4" /> Revocar e imprimir</Boton>
      </div>
    </Modal>
  );
}

function VerFoto({ id, cerrar }: { id: number; cerrar: () => void }) {
  const c = useQuery(consultas.consentimiento(id));
  return (
    <Modal titulo="Hoja firmada" cerrar={cerrar}>
      {!c.data ? <Cargando /> : c.data.foto ? (
        <img src={c.data.foto} alt="Foto del consentimiento firmado" className="w-full rounded-2xl ring-1 ring-line" />
      ) : <Vacio>No hay foto.</Vacio>}
    </Modal>
  );
}

/** En el aviso: el consentimiento ya se imprimió; falta marcar que lo firmó (o reimprimirlo). */
function PendienteAcciones({ c }: { c: ConsentimientoResumen }) {
  const cliente = useQueryClient();
  const firmado = useMutation({
    mutationFn: () => api<Consentimiento>(`/consentimientos/${c.id}/firma`, { method: 'PATCH', body: { enPapel: true } }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['consentimientos', c.pacienteId] }),
  });
  return (
    <span className="flex gap-1.5">
      <Boton chico variante="secundario" onClick={() => abrirConsentimiento(c.id, true)}><Printer className="size-3.5" /> Reimprimir</Boton>
      <Boton chico cargando={firmado.isPending} onClick={() => firmado.mutate()}><Check className="size-3.5" /> Ya firmó</Boton>
    </span>
  );
}
