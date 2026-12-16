import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, MessageCircle, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import { Pagina } from '../components/Layout';
import { Boton, Cargando, Insignia, Tarjeta, Vacio } from '../components/ui';
import { api } from '../lib/api';
import { consultas } from '../lib/consultas';
import { cx, diaLima, fechaLarga, hora, mediodia } from '../lib/formato';
import type { Recordatorio } from '../lib/tipos';

export function Recordatorios() {
  const cliente = useQueryClient();
  const [dias, setDias] = useState(1);
  const dia = diaLima(dias);
  const [elegido, setElegido] = useState<number | null>(null);

  const lista = useQuery(consultas.recordatorios(dia));
  const marcar = useMutation({
    mutationFn: (id: number) => api(`/recordatorios/${id}/enviado`, { method: 'POST' }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['recordatorios'] });
      cliente.invalidateQueries({ queryKey: ['resumen'] });
    },
  });

  /** Abre WhatsApp con el mensaje listo. El envío final lo hace la persona en WhatsApp. */
  const enviar = (r: Recordatorio) => {
    if (!r.enlaceWhatsApp) return;
    window.open(r.enlaceWhatsApp, '_blank', 'noopener');
    marcar.mutate(r.id);
    setElegido(r.id);
  };

  const filas = lista.data ?? [];
  const enviados = filas.filter((r) => r.recordatorioEnviadoEn).length;
  const actual = filas.find((r) => r.id === elegido) ?? filas.find((r) => !r.recordatorioEnviadoEn) ?? filas[0];

  return (
    <Pagina titulo="Recordatorios por WhatsApp" subtitulo="El sistema prepara el mensaje; tú presionas Enviar en WhatsApp">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-0.5 rounded-xl border border-line bg-white p-1">
          {[{ d: 0, t: 'Hoy' }, { d: 1, t: 'Mañana' }, { d: 2, t: 'Pasado mañana' }].map((o) => (
            <button key={o.d} onClick={() => { setDias(o.d); setElegido(null); }}
              className={cx('rounded-[7px] px-3.5 py-1.5 text-[13px]', dias === o.d ? 'bg-brand-soft font-bold text-brand' : 'font-medium text-muted')}>
              {o.t}
            </button>
          ))}
        </div>
        <span className="text-sm font-semibold">{fechaLarga(mediodia(dia))}</span>
        <span className="ml-auto text-[13px] font-semibold">{enviados} de {filas.length} enviados</span>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        <Tarjeta className="!p-2">
          {lista.isLoading ? <Cargando /> : !filas.length ? <Vacio>No hay citas ese día.</Vacio> : (
            <ul className="text-[13px]">
              {filas.map((r, i) => (
                <li key={r.id} onClick={() => setElegido(r.id)} style={{ animationDelay: `${Math.min(i, 15) * 30}ms` }}
                  className={cx('aparecer grid cursor-pointer grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-2xl border-t border-line px-3 py-3 first:border-0 md:grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] md:px-4',
                    actual?.id === r.id && 'bg-brand-soft/60')}>
                  <span className="font-bold">{hora(r.inicio)}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.paciente.nombres} {r.paciente.apellidos}</span>
                    <span className="block text-[11px] text-muted">{r.paciente.telefono ?? 'Sin celular registrado'}</span>
                  </span>
                  {/* En el celular, doctor y estado bajan a una segunda línea */}
                  <span className="col-start-2 row-start-2 flex flex-wrap items-center gap-2 md:contents">
                    <span className="text-xs text-muted md:text-[13px] md:text-ink">{r.doctor.nombre}</span>
                    <span>
                      {r.estado === 'confirmada' ? <Insignia tono="ok"><Check className="size-3.5" /> Confirmó</Insignia>
                        : r.estado === 'reprogramar' ? <Insignia tono="danger"><RefreshCw className="size-3.5" /> Pide reprogramar</Insignia>
                        : r.recordatorioEnviadoEn ? <Insignia tono="info"><Send className="size-3.5" /> Enviado</Insignia>
                        : <Insignia tono="warn"><Clock className="size-3.5" /> Por enviar</Insignia>}
                    </span>
                  </span>
                  <span className="col-start-3 row-start-1 text-right md:col-start-auto md:row-start-auto">
                    <Boton chico variante={r.recordatorioEnviadoEn ? 'secundario' : 'whatsapp'} disabled={!r.enlaceWhatsApp}
                      onClick={(e) => { e.stopPropagation(); enviar(r); }}>
                      <MessageCircle className="size-3.5" /> {r.recordatorioEnviadoEn ? 'Reenviar' : 'Enviar'}
                    </Boton>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        {actual && (
          <Tarjeta titulo="Vista previa del mensaje">
            <p className="mb-3 text-[13px] font-semibold">{actual.paciente.nombres} {actual.paciente.apellidos}
              <span className="block text-xs font-normal text-muted">{actual.paciente.telefono}</span></p>
            <div className="rounded-xl bg-[#EFE7DD] p-3.5">
              <p className="ml-auto max-w-[92%] whitespace-pre-wrap break-words rounded-xl bg-[#D9FDD3] px-3 py-2.5 text-[13px] leading-relaxed">{actual.mensaje}</p>
            </div>
            <Boton variante="whatsapp" className="mt-4 w-full" disabled={!actual.enlaceWhatsApp} onClick={() => enviar(actual)}>
              <MessageCircle className="size-4" /> Abrir en WhatsApp
            </Boton>
          </Tarjeta>
        )}
      </div>
    </Pagina>
  );
}
