import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, Printer } from 'lucide-react';
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Boton, Cargando } from '../components/ui';
import { HojaReceta, numeroReceta } from '../features/recetas/HojaReceta';
import { enlaceWhatsApp, textoWhatsApp } from '../features/recetas/ListaRecetas';
import { consultas } from '../lib/consultas';

/** La receta sola, en tamaño A5, lista para imprimir o "Guardar como PDF". */
export function ImprimirReceta() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const r = useQuery(consultas.receta(id));
  const d = r.data;

  useEffect(() => {
    if (!d) return;
    document.title = `Receta ${numeroReceta(d.id)} · ${d.paciente.nombres} ${d.paciente.apellidos}`;
    if (params.get('imprimir')) setTimeout(() => window.print(), 600);
  }, [d, params]);

  if (!d) return <div className="grid h-full place-items-center"><Cargando /></div>;
  return (
    <div className="min-h-full py-8 print:py-0">
      <style>{'@page { size: A5 portrait; margin: 0; }'}</style>
      <div className="no-imprimir mx-auto mb-5 flex max-w-[148mm] items-center gap-2">
        <Boton variante="secundario" chico onClick={() => window.close()}><ArrowLeft className="size-3.5" /> Cerrar</Boton>
        <span className="flex-1" />
        {d.paciente.telefono && (
          <a href={enlaceWhatsApp(d.paciente.telefono, textoWhatsApp(d, `${d.paciente.nombres} ${d.paciente.apellidos}`, d.doctor.nombre, d.sede?.nombre))}
            target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-wa px-3.5 py-1.5 text-xs font-semibold text-white">
            <MessageCircle className="size-3.5" /> Enviar por WhatsApp
          </a>
        )}
        <Boton chico onClick={() => window.print()}><Printer className="size-3.5" /> Imprimir o guardar PDF</Boton>
      </div>
      <HojaReceta className="mx-auto min-h-[210mm] w-[148mm] print:min-h-[209mm]" d={{
        numero: d.id, fecha: d.creadoEn, clinica: d.sede, doctor: d.doctor, paciente: d.paciente,
        diagnostico: d.diagnostico, items: d.items, indicaciones: d.indicaciones,
      }} />
    </div>
  );
}
