import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MessageCircle, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Aviso, Boton, Campo, Cargando, Tarjeta } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import type { Sede } from '../../lib/tipos';
import { EditorHorario } from '../../components/EditorHorario';
import { textoHorario, type Turno } from '../../lib/horario';

/** Nombre, dirección, teléfono general, WhatsApp para citas y horario: salen en recordatorios y en el enlace de confirmación. */
export function DatosClinica() {
  const cliente = useQueryClient();
  const clinica = useQuery(consultas.clinica());
  const [f, setF] = useState({ nombre: '', direccion: '', distrito: '', ciudad: '', mapa: '', telefono: '', whatsapp: '', email: '', horario: '' });
  const [turnos, setTurnos] = useState<Turno[]>([]);
  useEffect(() => {
    const c = clinica.data;
    if (c) {
      setF({ nombre: c.nombre, direccion: c.direccion, distrito: c.distrito ?? '', ciudad: c.ciudad ?? '', mapa: c.mapa ?? '', telefono: c.telefono ?? '', whatsapp: c.whatsapp ?? '', email: c.email ?? '', horario: c.horario ?? '' });
      setTurnos(c.turnos ?? []);
    }
  }, [clinica.data]);
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const guardar = useMutation({
    // El texto del horario (el de los recordatorios) se arma solo con el horario por días
    mutationFn: () => api<Sede>('/clinica', { method: 'PATCH', body: { ...f, turnos, horario: turnos.length ? textoHorario(turnos) : f.horario } }),
    onSuccess: (s) => {
      cliente.setQueryData(consultas.clinica().queryKey, s);
      cliente.invalidateQueries({ queryKey: ['recordatorios'] });
      cliente.invalidateQueries({ queryKey: ['citas'] });
    },
  });
  const err = guardar.error as ApiError | null;
  const ejemplo = f.whatsapp || f.telefono;

  return (
    <Tarjeta titulo="Datos de la clínica">
      {clinica.isLoading ? <Cargando /> : (
        <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Campo etiqueta="Nombre de la clínica" value={f.nombre} onChange={cambiar('nombre')} required />
            <Campo etiqueta="Dirección" value={f.direccion} onChange={cambiar('direccion')} required placeholder="Calle Peral N° 316, Of. 303" />
            <Campo etiqueta="Distrito" value={f.distrito} onChange={cambiar('distrito')} placeholder="Cercado de Arequipa" />
            <Campo etiqueta="Ciudad" value={f.ciudad} onChange={cambiar('ciudad')} placeholder="Arequipa" />
            <Campo etiqueta="Teléfono general para citas" value={f.telefono} onChange={cambiar('telefono')} placeholder="(01) 456 7890" inputMode="tel" />
            <Campo etiqueta="WhatsApp para agendar o reprogramar" value={f.whatsapp} onChange={cambiar('whatsapp')} placeholder="987 654 321" inputMode="tel" />
            <Campo etiqueta="Correo de la clínica" type="email" value={f.email} onChange={cambiar('email')} placeholder="citas@odontofamily.pe" />
            <Campo etiqueta="Enlace de Google Maps (opcional)" value={f.mapa} onChange={cambiar('mapa')} placeholder="Si lo dejas vacío, se arma con la dirección" />
          </div>
          <div>
            <p className="mb-1 text-[13px] font-semibold">Horario de atención</p>
            <p className="mb-3 text-xs text-muted">Sale en la página web ("Abierto ahora"), en los recordatorios, y la agenda avisa si agendas fuera de él.</p>
            <EditorHorario valor={turnos} onChange={setTurnos} />
            {turnos.length > 0 && <p className="mt-2 text-xs text-muted">Se verá así: <b className="text-ink">{textoHorario(turnos)}</b></p>}
          </div>
          {ejemplo && (
            <div className="flex items-start gap-3 rounded-2xl bg-[#e7f8ee] px-4 py-3 text-[13px] text-[#14532d]">
              <MessageCircle className="mt-0.5 size-4 shrink-0" />
              <p>Así termina cada recordatorio por WhatsApp: <i>“¿Dudas? Escríbenos o llámanos al {ejemplo}.”</i> Y en el enlace de confirmación el paciente verá un botón para escribirles.</p>
            </div>
          )}
          {err && <Aviso>{err.errores?.map((x) => x.mensaje).join('. ') || err.message}</Aviso>}
          <div className="flex items-center justify-end gap-3">
            {guardar.isSuccess && !guardar.isPending && <span className="flex items-center gap-1.5 text-sm font-semibold text-ok"><CheckCircle2 className="size-4" /> Guardado</span>}
            <Boton type="submit" cargando={guardar.isPending}><Save className="size-4" /> Guardar</Boton>
          </div>
        </form>
      )}
    </Tarjeta>
  );
}
