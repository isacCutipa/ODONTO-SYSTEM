import { ArrowRight, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAbrirAtencion } from '../lib/atenciones';
import { useAuth } from '../lib/auth';
import type { Cita } from '../lib/tipos';
import { Boton } from './ui';

/** Botón de una cita: atenderla (abre la atención) o ir a la atención que ya tiene. */
export function AccionAtencion({ cita }: { cita: Cita }) {
  const { usuario } = useAuth();
  const abrir = useAbrirAtencion();

  if (cita.atencion) {
    return (
      <Link to={`/atenciones/${cita.atencion.id}`} onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-brand hover:underline">
        {cita.atencion.estado === 'en_curso' ? 'Continuar' : 'Ver atención'} <ArrowRight className="size-3.5" />
      </Link>
    );
  }
  const puede = usuario!.esDoctor && !['cancelada', 'atendida', 'no_asistio'].includes(cita.estado);
  if (!puede) return null;
  return (
    <Boton chico variante="suave" cargando={abrir.isPending} title={abrir.error?.message}
      onClick={(e) => { e.stopPropagation(); abrir.mutate({ pacienteId: cita.paciente.id, citaId: cita.id }); }}>
      <Stethoscope className="size-3.5" /> Atender
    </Boton>
  );
}
