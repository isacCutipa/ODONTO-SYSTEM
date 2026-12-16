import type { TipoDocumento } from '../../lib/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { MessageCircle, Pencil, Pill, Plus, Printer } from 'lucide-react';
import { useState } from 'react';
import { Boton, Cargando, Tarjeta, Vacio } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { fechaCorta } from '../../lib/formato';
import type { Receta, RecetaResumen } from '../../lib/tipos';
import { EditorReceta, type ProcedimientoHecho } from './EditorReceta';
import { posologia } from './HojaReceta';

export const abrirImpresion = (id: number, imprimir = false) => window.open(`/imprimir/receta/${id}${imprimir ? '?imprimir=1' : ''}`, '_blank');

/** Texto de la receta para mandarla por WhatsApp al paciente. */
export function textoWhatsApp(r: Pick<RecetaResumen, 'items' | 'indicaciones' | 'diagnostico' | 'creadoEn'>, paciente: string, doctor: string, clinica?: string) {
  return [
    `*Receta${clinica ? ` · ${clinica}` : ''}* (${fechaCorta(r.creadoEn)})`,
    `Paciente: ${paciente}`,
    '',
    ...r.items.map((i, n) => `${n + 1}) *${i.nombre} ${i.concentracion}*${i.cantidad ? ` (${i.cantidad})` : ''}\n   ${posologia(i)}${i.indicaciones ? `\n   _${i.indicaciones}_` : ''}`),
    ...(r.indicaciones ? ['', `Indicaciones: ${r.indicaciones.replace(/\n/g, ' ')}`] : []),
    '', doctor,
  ].join('\n');
}
export function enlaceWhatsApp(telefono: string | null | undefined, texto: string) {
  const d = (telefono ?? '').replace(/\D/g, '');
  return `https://wa.me/${d.length === 9 ? `51${d}` : d}?text=${encodeURIComponent(texto)}`;
}

/** Recetas de un paciente (o de una atención) con ver, imprimir, WhatsApp y editar. */
export function ListaRecetas({ paciente, atencionId, hechos, titulo = 'Recetas' }: {
  paciente: { id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; alergias: string | null; telefono: string | null };
  atencionId?: number | null; hechos: ProcedimientoHecho[]; titulo?: string;
}) {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const recetas = useQuery(consultas.recetas(paciente.id));
  const clinica = useQuery(consultas.clinica());
  const [editor, setEditor] = useState<{ receta: Receta | null } | null>(null);
  const puede = usuario!.esDoctor || usuario!.rol === 'admin';
  const lista = (recetas.data ?? []).filter((r) => atencionId === undefined || r.atencionId === atencionId);

  const editar = async (id: number) => setEditor({ receta: await cliente.fetchQuery(consultas.receta(id)) });

  return (
    <Tarjeta titulo={titulo} accion={puede && <Boton chico onClick={() => setEditor({ receta: null })}><Plus className="size-3.5" /> Nueva receta</Boton>}>
      {recetas.isLoading ? <Cargando /> : !lista.length ? (
        <Vacio>{atencionId !== undefined ? 'Aún no hay receta en esta atención.' : 'Este paciente aún no tiene recetas.'}</Vacio>
      ) : (
        <ul className="space-y-2.5">
          <AnimatePresence initial={false}>
            {lista.map((r) => (
              <motion.li key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl bg-white/80 p-4 ring-1 ring-white">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Pill className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold">{fechaCorta(r.creadoEn)} · {r.doctor.nombre}</p>
                    {r.diagnostico && <p className="truncate text-xs text-muted">{r.diagnostico}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.items.map((i, n) => (
                        <span key={n} className="rounded-full bg-canvas px-2.5 py-1 text-[11.5px] font-semibold" title={posologia(i)}>{i.nombre} {i.concentracion}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-1.5">
                  {puede && <Boton chico variante="secundario" onClick={() => editar(r.id)}><Pencil className="size-3.5" /> Editar</Boton>}
                  {paciente.telefono && (
                    <a href={enlaceWhatsApp(paciente.telefono, textoWhatsApp(r, `${paciente.nombres} ${paciente.apellidos}`, r.doctor.nombre, clinica.data?.nombre))}
                      target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-wa px-3.5 py-1.5 text-xs font-semibold text-white">
                      <MessageCircle className="size-3.5" /> WhatsApp
                    </a>
                  )}
                  <Boton chico onClick={() => abrirImpresion(r.id, true)}><Printer className="size-3.5" /> PDF / imprimir</Boton>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <AnimatePresence>
        {editor && (
          <EditorReceta key={editor.receta?.id ?? 'nueva'} paciente={paciente} atencionId={editor.receta ? editor.receta.atencionId : atencionId} hechos={hechos}
            receta={editor.receta} cerrar={() => setEditor(null)}
            alGuardar={(r, imprimir) => {
              cliente.invalidateQueries({ queryKey: ['recetas', paciente.id] });
              cliente.setQueryData(consultas.receta(r.id).queryKey, r);
              setEditor(null);
              if (imprimir) abrirImpresion(r.id, true);
            }} />
        )}
      </AnimatePresence>
    </Tarjeta>
  );
}

