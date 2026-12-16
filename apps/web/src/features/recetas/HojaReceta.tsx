import type { TipoDocumento } from '../../lib/tipos';
const ETIQUETA_DOC: Record<TipoDocumento, string> = { DNI: 'DNI', CE: 'C.E.', PASAPORTE: 'Pasaporte', NINGUNO: 'Documento' };
import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { Simbolo } from '../../components/Logo';
import { cx, edad, fechaLarga } from '../../lib/formato';
import type { ItemReceta, Sede } from '../../lib/tipos';

export interface DatosHoja {
  numero?: number | null;
  fecha: string;
  clinica: Pick<Sede, 'nombre' | 'direccion' | 'telefono' | 'whatsapp'> | null;
  doctor: { nombre: string; especialidad?: string | null; cop?: string | null; color: string };
  paciente: { nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; alergias?: string | null };
  diagnostico: string;
  items: ItemReceta[];
  indicaciones: string;
}

/** "Tomar 1 cápsula cada 8 horas por 7 días · vía oral" */
export function posologia(i: ItemReceta) {
  const partes = [i.dosis && `${/^(tomar|aplicar|enjuagar|usar|colocar)/i.test(i.dosis) ? '' : 'Tomar '}${i.dosis}`, i.frecuencia, i.duracion && `por ${i.duracion}`].filter(Boolean);
  return [partes.join(' '), i.via && `vía ${i.via.toLowerCase()}`].filter(Boolean).join(' · ');
}
export const numeroReceta = (n: number) => `RX-${String(n).padStart(6, '0')}`;

/**
 * La hoja de la receta: se ve igual en la vista previa del editor, en pantalla y al imprimir o guardar en PDF.
 */
export function HojaReceta({ d, seleccionado, alElegir, className }: {
  d: DatosHoja; seleccionado?: number | null; alElegir?: (i: number) => void; className?: string;
}) {
  return (
    <article className={cx('hoja-receta relative flex flex-col overflow-hidden rounded-[22px] bg-white text-ink shadow-[0_30px_60px_-30px_rgba(20,30,80,0.35)] ring-1 ring-line', className)}
      style={{ ['--acento' as string]: d.doctor.color }}>
      {/* Franja superior con el color del doctor */}
      <div className="h-2" style={{ background: `linear-gradient(90deg, ${d.doctor.color}, var(--color-brand))` }} />
      <header className="flex items-start gap-3 px-8 pb-4 pt-6">
        <Simbolo tamano={42} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold tracking-[-0.02em]">{d.clinica?.nombre ?? 'Odonto-Family'}</p>
          <p className="text-[11px] text-muted">Clínica dental</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold">{d.doctor.nombre}</p>
          {d.doctor.especialidad && <p className="text-[11px] text-muted">{d.doctor.especialidad}</p>}
          {d.doctor.cop && <p className="text-[11px] font-semibold" style={{ color: d.doctor.color }}>COP {d.doctor.cop}</p>}
        </div>
      </header>

      <div className="mx-8 grid grid-cols-[1fr_auto_auto] gap-x-6 gap-y-1 rounded-2xl bg-canvas/80 px-4 py-3 text-[12px]">
        <Dato etiqueta="Paciente" valor={`${d.paciente.nombres} ${d.paciente.apellidos}`} />
        <Dato etiqueta={ETIQUETA_DOC[d.paciente.tipoDocumento ?? 'DNI']} valor={d.paciente.dni ?? '—'} />
        <Dato etiqueta="Edad" valor={d.paciente.fechaNacimiento ? edad(d.paciente.fechaNacimiento) : '—'} />
        <Dato etiqueta="Fecha" valor={fechaLarga(d.fecha)} />
        {d.paciente.alergias && <div className="col-span-2"><Dato etiqueta="Alergias" valor={d.paciente.alergias} peligro /></div>}
      </div>

      {d.diagnostico && (
        <p className="mx-8 mt-3 text-[12px]"><span className="font-bold text-muted">Diagnóstico: </span>{d.diagnostico}</p>
      )}

      <div className="relative flex-1 px-8 pb-2 pt-4">
        <p className="mb-2 font-serif text-[34px] font-semibold italic leading-none" style={{ color: d.doctor.color }}>Rp.</p>
        {!d.items.length ? (
          <p className="py-8 text-center text-sm text-subtle">Agrega medicamentos para verlos aquí</p>
        ) : (
          <ol className="space-y-2.5">
            {d.items.map((i, n) => (
              <li key={n} onClick={() => alElegir?.(n)}
                className={cx('rounded-xl px-3 py-2 transition', alElegir && 'cursor-pointer hover:bg-canvas', seleccionado === n && 'bg-brand-soft ring-1 ring-brand/40')}>
                <div className="flex items-baseline gap-2">
                  <span className="text-[13px] font-bold text-subtle">{n + 1}.</span>
                  <p className="flex-1 text-[14px] font-bold">
                    {i.nombre || 'Medicamento'} {i.concentracion && <span className="font-semibold">{i.concentracion}</span>}
                    {i.forma && <span className="text-[12px] font-medium text-muted"> · {i.forma}</span>}
                  </p>
                  {i.cantidad && <span className="whitespace-nowrap text-[12px] font-semibold text-muted">Cant.: {i.cantidad}</span>}
                </div>
                {posologia(i) && <p className="ml-5 text-[13px]">{posologia(i)}</p>}
                {i.indicaciones && <p className="ml-5 text-[11.5px] italic text-muted">{i.indicaciones}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      {d.indicaciones && (
        <div className="mx-8 mt-2 rounded-2xl border border-dashed border-line px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">Indicaciones</p>
          <p className="whitespace-pre-line text-[12.5px]">{d.indicaciones}</p>
        </div>
      )}

      <footer className="mt-auto px-8 pb-6 pt-8">
        <div className="flex items-end justify-between gap-6">
          <div className="text-[10.5px] leading-relaxed text-muted">
            {d.clinica?.direccion && <p className="flex items-center gap-1"><MapPin className="size-3" /> {d.clinica.direccion}</p>}
            {d.clinica?.telefono && <p className="flex items-center gap-1"><Phone className="size-3" /> {d.clinica.telefono}</p>}
            {d.clinica?.whatsapp && <p className="flex items-center gap-1"><MessageCircle className="size-3" /> {d.clinica.whatsapp}</p>}
          </div>
          <div className="w-48 text-center">
            <div className="border-t border-ink/60 pt-1.5">
              <p className="text-[11.5px] font-bold">{d.doctor.nombre}</p>
              <p className="text-[10.5px] text-muted">Firma y sello{d.doctor.cop && ` · COP ${d.doctor.cop}`}</p>
            </div>
          </div>
        </div>
        <p className="mt-4 text-center text-[10px] text-subtle">{d.numero ? `Receta ${numeroReceta(d.numero)} · ` : ''}Válida por 30 días desde su emisión</p>
      </footer>
    </article>
  );
}

function Dato({ etiqueta, valor, peligro }: { etiqueta: string; valor: string; peligro?: boolean }) {
  return (
    <p className="min-w-0 truncate">
      <span className="text-muted">{etiqueta}: </span>
      <span className={cx('font-semibold', peligro && 'text-danger')}>{valor}</span>
    </p>
  );
}
