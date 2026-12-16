import { useQuery } from '@tanstack/react-query';
import { Check, MessageCircle, PhoneOff, Send, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Boton, Portal } from '../../components/ui';
import { consultas } from '../../lib/consultas';
import { enlaceWhatsApp } from '../../lib/exportar';
import { cx, soles } from '../../lib/formato';

export interface Destinatario { id: number; nombres: string; apellidos: string; telefono: string | null; saldo: number }

/**
 * WhatsApp a varios pacientes: el mensaje se escribe una vez y se envía uno por uno
 * (WhatsApp no deja mandar en grupo desde la web, así que cada clic abre el chat ya escrito).
 */
export function EnviarMensajes({ lista, plantilla, cerrar }: { lista: Destinatario[]; plantilla: string; cerrar: () => void }) {
  const clinica = useQuery(consultas.clinica());
  const [texto, setTexto] = useState(plantilla);
  const [enviados, setEnviados] = useState<Set<number>>(new Set());
  const conTelefono = lista.filter((d) => enlaceWhatsApp(d.telefono, 'x'));
  const siguiente = conTelefono.find((d) => !enviados.has(d.id));

  const mensaje = (d: Destinatario) => texto
    .replaceAll('{nombre}', d.nombres.split(' ')[0])
    .replaceAll('{saldo}', soles(Math.max(0, d.saldo)))
    .replaceAll('{clinica}', clinica.data?.nombre ?? 'la clínica');
  const enviar = (d: Destinatario) => {
    const url = enlaceWhatsApp(d.telefono, mensaje(d));
    if (!url) return;
    window.open(url, '_blank', 'noopener');
    setEnviados((s) => new Set(s).add(d.id));
  };

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} onMouseDown={cerrar}>
        <motion.div role="dialog" aria-modal="true" aria-labelledby="mensajes-titulo" onMouseDown={(e) => e.stopPropagation()}
          initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
          <header className="flex items-start gap-3 border-b border-line px-6 py-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-wa text-white"><MessageCircle className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="mensajes-titulo" className="text-lg font-bold">Enviar WhatsApp</h2>
              <p className="text-sm text-muted">{lista.length} paciente{lista.length === 1 ? '' : 's'} · {enviados.size} enviado{enviados.size === 1 ? '' : 's'}</p>
            </div>
            <button onClick={cerrar} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>

          <div className="overflow-y-auto px-6 py-5">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold">Mensaje</span>
              <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4}
                className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10" />
            </label>
            <p className="mt-1.5 text-xs text-muted">
              Se cambia solo en cada mensaje: <b>{'{nombre}'}</b> el nombre del paciente · <b>{'{saldo}'}</b> lo que debe · <b>{'{clinica}'}</b> tu clínica
            </p>
            {lista[0] && (
              <div className="mt-4 rounded-2xl bg-[#e7f8ee] p-3 text-[13px]">
                <p className="mb-1 text-[11px] font-bold text-ok">ASÍ LE LLEGA A {lista[0].nombres.split(' ')[0].toUpperCase()}</p>
                <p className="whitespace-pre-wrap">{mensaje(lista[0])}</p>
              </div>
            )}

            <ul className="mt-5 divide-y divide-line rounded-2xl ring-1 ring-line">
              {lista.map((d) => {
                const tiene = !!enlaceWhatsApp(d.telefono, 'x');
                const listo = enviados.has(d.id);
                return (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold">{d.nombres} {d.apellidos}</p>
                      <p className="text-xs text-muted">{d.telefono ?? 'Sin teléfono registrado'}</p>
                    </div>
                    {!tiene ? <span className="flex items-center gap-1 text-xs text-subtle"><PhoneOff className="size-3.5" /> No se puede</span>
                      : listo ? <button onClick={() => enviar(d)} className="flex items-center gap-1 rounded-full bg-ok-soft px-3 py-1.5 text-xs font-semibold text-ok"><Check className="size-3.5" /> Enviado</button>
                      : <button onClick={() => enviar(d)} className="flex items-center gap-1 rounded-full bg-wa px-3 py-1.5 text-xs font-semibold text-white hover:brightness-95"><Send className="size-3.5" /> Enviar</button>}
                  </li>
                );
              })}
            </ul>
          </div>

          <footer className="flex items-center gap-3 border-t border-line px-6 py-4">
            <p className={cx('flex-1 text-xs', siguiente ? 'text-muted' : 'font-semibold text-ok')}>
              {siguiente ? `Sigue: ${siguiente.nombres} ${siguiente.apellidos}` : conTelefono.length ? '¡Listo! Ya enviaste a todos.' : 'Ninguno tiene teléfono registrado.'}
            </p>
            {siguiente
              ? <Boton variante="whatsapp" onClick={() => enviar(siguiente)}><Send className="size-4" /> Enviar al siguiente</Boton>
              : <Boton variante="secundario" onClick={cerrar}>Cerrar</Boton>}
          </footer>
        </motion.div>
      </motion.div>
    </Portal>
  );
}
