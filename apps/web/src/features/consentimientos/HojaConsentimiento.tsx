import type { TipoDocumento } from '../../lib/tipos';
const DOC: Record<TipoDocumento, string> = { DNI: 'D.N.I.', CE: 'Carné de Extranjería', PASAPORTE: 'Pasaporte', NINGUNO: 'D.N.I.' };
import { Fingerprint } from 'lucide-react';
import type { ReactNode } from 'react';
import { Simbolo } from '../../components/Logo';
import { cx, edad, fechaLarga } from '../../lib/formato';
import type { Representante, RiesgoConsentimiento, Sede } from '../../lib/tipos';

export interface DatosConsentimiento {
  numero?: number | null;
  fecha: string;
  titulo: string;
  tipo: 'general' | 'especifico';
  riesgo: RiesgoConsentimiento;
  clinica: Pick<Sede, 'nombre' | 'direccion' | 'telefono'> | null;
  doctor: { nombre: string; especialidad?: string | null; cop?: string | null };
  paciente: { nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; telefono?: string | null; email?: string | null; direccion?: string | null };
  representante: Representante | null;
  diagnostico: string;
  procedimiento: string;
  riesgos: string[];
  texto: string;
  firma: string | null;
  revocado?: { en: string; por: string } | null;
}

export const numeroConsentimiento = (n: number) => `CI-${String(n).padStart(6, '0')}`;

/** Espacio para completar a mano cuando falta el dato. */
const Linea = ({ ancho = 'min-w-[38mm]' }: { ancho?: string }) => <span className={cx('inline-block translate-y-[2px] border-b border-dotted border-ink/50', ancho)}>&nbsp;</span>;
const Dato = ({ v, ancho }: { v?: string | null; ancho?: string }) => (v?.trim() ? <b className="font-semibold">{v}</b> : <Linea ancho={ancho} />);
const Casilla = ({ marcada, children }: { marcada: boolean; children: ReactNode }) => (
  <span className="mx-1 inline-flex items-center gap-1 whitespace-nowrap">
    <span className={cx('inline-grid size-[11px] translate-y-[1px] place-items-center border border-ink text-[9px] font-bold leading-none', marcada && 'bg-ink text-white')}>{marcada ? '✓' : ''}</span>
    <span className="font-semibold uppercase">{children}</span>
  </span>
);

/**
 * El documento del consentimiento informado: igual en la vista previa, en pantalla y al imprimir (A4).
 * Lo que no se sabe queda como línea punteada para completarlo a mano.
 */
export function HojaConsentimiento({ d, className }: { d: DatosConsentimiento; className?: string }) {
  const nombrePaciente = `${d.paciente.nombres} ${d.paciente.apellidos}`;
  const familiar = !!d.representante;
  const anios = d.paciente.fechaNacimiento ? edad(d.paciente.fechaNacimiento).replace(' años', '') : null;
  const parrafos = d.texto.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  return (
    <article className={cx('hoja-consentimiento relative flex flex-col bg-white text-[11px] leading-[1.5] text-ink', className)}>
      <header className="flex items-start gap-3 border-b border-ink/15 pb-2.5">
        <Simbolo tamano={36} />
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold tracking-[-0.02em]">{d.clinica?.nombre ?? 'Odonto-Family'}</p>
          <p className="text-[10px] text-muted">{[d.clinica?.direccion, d.clinica?.telefono].filter(Boolean).join(' · ') || 'Clínica dental'}</p>
        </div>
        <div className="text-right text-[10px] text-muted">
          {d.numero && <p className="font-semibold text-ink">{numeroConsentimiento(d.numero)}</p>}
          <p>{fechaLarga(d.fecha)}</p>
        </div>
      </header>

      <div className="mt-3 text-center">
        <h1 className="text-[15px] font-bold tracking-wide underline underline-offset-4">CONSENTIMIENTO INFORMADO</h1>
        <p className="mt-0.5 text-[11px] font-semibold text-muted">{d.tipo === 'general' ? 'General · tratamientos odontológicos' : d.titulo}</p>
      </div>

      <p className="mt-3 text-justify">
        Yo <Dato v={familiar ? d.representante!.nombre : nombrePaciente} ancho="min-w-[60mm]" />
        {familiar
          ? <>, identificado(a) con D.N.I. <Dato v={d.representante!.dni} ancho="min-w-[22mm]" />{d.representante!.parentesco && <> ({d.representante!.parentesco})</>}</>
          : <>, de <Dato v={anios} ancho="min-w-[8mm]" /> años de edad, identificado(a) con {DOC[d.paciente.tipoDocumento ?? 'DNI']} <Dato v={d.paciente.dni ?? ''} ancho="min-w-[22mm]" /></>}
        , domiciliado(a) en <Dato v={d.paciente.direccion} ancho="min-w-[55mm]" />, telf. <Dato v={d.paciente.telefono} ancho="min-w-[22mm]" />,
        correo <Dato v={d.paciente.email} ancho="min-w-[35mm]" />, en mi calidad de
        <Casilla marcada={!familiar}>paciente</Casilla>
        <Casilla marcada={familiar}>familiar directo</Casilla>
        del paciente <Dato v={nombrePaciente} />{familiar && d.paciente.dni && <> ({DOC[d.paciente.tipoDocumento ?? 'DNI']} <Dato v={d.paciente.dni} />)</>}, y en pleno uso de mis facultades mentales y de mis
        derechos de salud (Ley N.° 26842, Ley General de Salud), declaro haber recibido y entendido la información brindada por
        el (la) <Dato v={d.doctor.nombre} />{d.doctor.cop && <> (C.O.P. {d.doctor.cop})</>} sobre el estado de salud que {familiar ? 'padece mi familiar' : 'padezco'},
        los riesgos reales y potenciales que se pueden presentar como consecuencia de la patología o lesión actual, de los estudios y
        tratamiento que ella requiere.
      </p>

      <div className="mt-2 grid gap-0.5">
        <p>{familiar ? 'Padece de' : 'Padezco de'}: <Dato v={d.diagnostico} ancho="min-w-[120mm]" /></p>
        <p>Tratamiento quirúrgico o procedimiento propuesto: <Dato v={d.procedimiento} ancho="min-w-[90mm]" /></p>
      </div>

      {d.riesgos.length > 0 && (
        <div className="mt-2.5 rounded-lg border border-ink/20 px-3.5 py-2">
          <p className="text-[10.5px] font-bold uppercase tracking-wide">Riesgos y complicaciones que me fueron explicados</p>
          <ul className="mt-1 grid grid-cols-2 gap-x-5 gap-y-0.5">
            {d.riesgos.map((r, n) => <li key={n} className="flex gap-1.5"><span>•</span><span>{r}</span></li>)}
          </ul>
        </div>
      )}

      <div className="mt-2.5 space-y-1.5 text-justify">
        {parrafos.map((p, n) => (
          <p key={n}>{p.split(/(otorgo mi consentimiento)/i).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}</p>
        ))}
      </div>

      {/* Firmas */}
      <div className="mt-auto pt-4">
        <div className="grid grid-cols-[1fr_24mm_1fr] items-end gap-4">
          <div className="text-center">
            <div className="grid h-[20mm] place-items-end justify-center">
              {d.firma && <img src={d.firma} alt="Firma" className="max-h-[20mm] max-w-full object-contain" />}
            </div>
            <div className="border-t border-ink/70 pt-1 text-[10px]">
              <p className="font-semibold">{familiar ? d.representante!.nombre : nombrePaciente}</p>
              <p className="text-muted">Firma del {familiar ? 'responsable legal' : 'paciente'} · {familiar ? `D.N.I. ${d.representante!.dni || '…………'}` : `${DOC[d.paciente.tipoDocumento ?? 'DNI']} ${d.paciente.dni ?? '…………'}`}</p>
            </div>
          </div>
          <Huella />
          <div className="text-center">
            <div className="h-[20mm]" />
            <div className="border-t border-ink/70 pt-1 text-[10px]">
              <p className="font-semibold">{d.doctor.nombre}</p>
              <p className="text-muted">Firma y sello del odontólogo{d.doctor.cop && ` · C.O.P. ${d.doctor.cop}`}</p>
            </div>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-[1fr_24mm_1fr] items-end gap-4">
          <div className="text-center">
            <div className="h-[8mm]" />
            <div className="border-t border-ink/70 pt-1 text-[10px] text-muted">Firma de un testigo · D.N.I. …………………</div>
          </div>
          <Huella />
          <span />
        </div>
      </div>

      {/* Revocatoria */}
      <section className="mt-3 border-t-2 border-ink/80 pt-2">
        <p className="text-[11px] font-bold underline">REVOCATORIA</p>
        <p className="mt-1 text-justify">
          Yo don/ña <Dato v={d.revocado?.por} ancho="min-w-[60mm]" /> como paciente (y/o como su representante legal), revoco el consentimiento
          informado prestado en fecha <Dato v={d.revocado ? fechaLarga(d.fecha) : null} ancho="min-w-[30mm]" />, y declaro por tanto que, por motivos personales,
          no consiento en someterme (o en que el paciente se someta) al procedimiento o cirugía propuesta.
          {d.revocado && <> Revocado el <b>{fechaLarga(d.revocado.en)}</b>.</>}
        </p>
        <div className="mt-1 flex items-end gap-4">
          <div className="flex-1 border-t border-ink/70 pt-1 text-center text-[10px] text-muted">Firma · D.N.I.</div>
          <Huella />
        </div>
      </section>
    </article>
  );
}

function Huella() {
  return (
    <div className="flex flex-col items-center">
      <div className="grid h-[19mm] w-[16mm] place-items-center rounded-md border border-ink/40">
        <Fingerprint className="size-6 text-ink/15" strokeWidth={1.2} />
      </div>
      <p className="mt-0.5 text-[9px] text-muted">Huella digital</p>
    </div>
  );
}
