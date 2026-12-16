import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Boton, Cargando } from '../components/ui';
import { HojaConsentimiento, numeroConsentimiento } from '../features/consentimientos/HojaConsentimiento';
import { consultas } from '../lib/consultas';

/** El consentimiento en A4, listo para imprimir (firma y huella en papel) o "Guardar como PDF". */
export function ImprimirConsentimiento() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const c = useQuery(consultas.consentimiento(id));
  const d = c.data;

  useEffect(() => {
    if (!d) return;
    document.title = `${numeroConsentimiento(d.id)} · ${d.titulo} · ${d.paciente.nombres} ${d.paciente.apellidos}`;
    if (params.get('imprimir')) setTimeout(() => window.print(), 600);
  }, [d, params]);

  if (!d) return <div className="grid h-full place-items-center"><Cargando /></div>;
  return (
    <div className="min-h-full py-8 print:py-0">
      <style>{'@page { size: A4 portrait; margin: 0; }'}</style>
      <div className="no-imprimir mx-auto mb-5 flex max-w-[210mm] items-center gap-2">
        <Boton variante="secundario" chico onClick={() => window.close()}><ArrowLeft className="size-3.5" /> Cerrar</Boton>
        <span className="flex-1" />
        <Boton chico onClick={() => window.print()}><Printer className="size-3.5" /> Imprimir o guardar PDF</Boton>
      </div>
      <HojaConsentimiento className="mx-auto min-h-[297mm] w-[210mm] px-[16mm] py-[12mm] shadow-[0_30px_60px_-30px_rgba(20,30,80,0.35)] print:min-h-[296mm] print:shadow-none" d={{
        numero: d.id, fecha: d.firmadoEn ?? d.creadoEn, titulo: d.titulo, tipo: d.tipo, riesgo: d.riesgo,
        clinica: d.sede, doctor: d.doctor, paciente: d.paciente, representante: d.representante,
        diagnostico: d.diagnostico, procedimiento: d.procedimiento, riesgos: d.riesgos, texto: d.texto, firma: d.firma,
        revocado: d.revocadoEn ? { en: d.revocadoEn, por: d.revocadoPor ?? '' } : null,
      }} />
      {d.foto && (
        <div className="no-imprimir mx-auto mt-6 max-w-[210mm]">
          <p className="mb-2 text-sm font-bold">Foto de la hoja firmada</p>
          <img src={d.foto} alt="Hoja firmada" className="w-full rounded-2xl ring-1 ring-line" />
        </div>
      )}
    </div>
  );
}
