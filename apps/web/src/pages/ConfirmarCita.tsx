import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarCheck, CalendarClock, CalendarPlus, CalendarX2, Check, CheckCircle2, Clock, MapPin, MessageCircle, Phone, Stethoscope, X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { Aviso, Boton, Cargando } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { cx, hora } from '../lib/formato';
import type { EstadoCita, Sede } from '../lib/tipos';

interface CitaPublica {
  paciente: string; doctor: string; sede: Omit<Sede, 'id'>; inicio: string; fin: string; estado: EstadoCita;
  solicitud: string | null; puedeConfirmar: boolean; puedeCambiar: boolean; horasLimite: number;
}
type Respuesta = { respuesta: 'confirmar' | 'reprogramar' | 'cancelar'; nota?: string };

const zona = { timeZone: 'America/Lima' } as const;
const f = (o: Intl.DateTimeFormatOptions, d: string) => new Intl.DateTimeFormat('es-PE', { ...zona, ...o }).format(new Date(d));
const PREFERENCIAS = ['Por la mañana', 'Por la tarde', 'Otro día de esta semana', 'La próxima semana'];
const MOTIVOS = ['No podré asistir', 'Me siento mal', 'Ya no necesito la cita'];

/** Faltan 2 días · Es mañana · Es hoy */
function cuantoFalta(inicio: string) {
  const dia = (d: Date) => new Intl.DateTimeFormat('en-CA', zona).format(d);
  const hoy = new Date(`${dia(new Date())}T12:00:00-05:00`);
  const ese = new Date(`${dia(new Date(inicio))}T12:00:00-05:00`);
  const dias = Math.round((ese.getTime() - hoy.getTime()) / 864e5);
  if (dias < 0) return null;
  return dias === 0 ? 'Es hoy' : dias === 1 ? 'Es mañana' : `Faltan ${dias} días`;
}

/** Archivo .ics para agregar la cita al calendario del celular. */
function descargarIcs(c: CitaPublica) {
  const t = (d: string) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Odonto-Family//Citas//ES', 'BEGIN:VEVENT',
    `UID:${t(c.inicio)}-${Math.random().toString(36).slice(2)}@odonto-family`, `DTSTAMP:${t(new Date().toISOString())}`,
    `DTSTART:${t(c.inicio)}`, `DTEND:${t(c.fin)}`,
    `SUMMARY:Cita dental · ${c.sede.nombre}`, `DESCRIPTION:Con ${c.doctor}`, `LOCATION:${c.sede.direccion ?? ''}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Cita dental', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'cita-odonto-family.ics';
  a.click();
}

/** Página pública (sin sesión) que abre el paciente desde el enlace de WhatsApp. */
export function ConfirmarCita() {
  const { token } = useParams();
  const consultas = useQueryClient();
  const clave = ['cita-publica', token];
  const cita = useQuery({ queryKey: clave, queryFn: () => api<CitaPublica>(`/publico/citas/${token}`), retry: false });
  const [panel, setPanel] = useState<null | 'cambiar' | 'cancelar'>(null);
  const [prefs, setPrefs] = useState<string[]>([]);
  const [nota, setNota] = useState('');
  const responder = useMutation({
    mutationFn: (r: Respuesta) => api<CitaPublica>(`/publico/citas/${token}`, { body: r }),
    onSuccess: (d) => { consultas.setQueryData(clave, d); setPanel(null); setNota(''); setPrefs([]); },
  });
  const c = cita.data;
  const wa = c?.sede.whatsapp ? `https://wa.me/51${c.sede.whatsapp.replace(/\D/g, '').slice(-9)}` : null;
  const activa = !!c && ['pendiente', 'confirmada', 'reprogramar'].includes(c.estado) && new Date(c.inicio) > new Date();

  return (
    <div className="min-h-full px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-5 flex justify-center"><Logo /></div>
        {cita.isLoading && <Cargando />}
        {cita.error && <Aviso>{(cita.error as ApiError).message}</Aviso>}
        {c && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-center text-2xl font-semibold tracking-[-0.03em]">Hola, {c.paciente}</h1>
            <p className="mt-1 text-center text-sm text-muted">Esta es tu cita en {c.sede.nombre}</p>

            {/* El "ticket" de la cita */}
            <div className="mt-5 overflow-hidden rounded-[30px] bg-white shadow-[0_30px_60px_-30px_rgba(20,30,80,0.35)]">
              <div className={cx('relative px-6 pb-6 pt-5 text-white', c.estado === 'cancelada' || c.estado === 'no_asistio' ? 'bg-subtle' : 'bg-ink')}>
                <div className="flex items-start justify-between">
                  <p className="text-[13px] font-semibold capitalize text-white/70">{f({ weekday: 'long' }, c.inicio)}</p>
                  {activa && cuantoFalta(c.inicio) && <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">{cuantoFalta(c.inicio)}</span>}
                </div>
                <div className="mt-1 flex items-end gap-4">
                  <p className="text-[64px] font-bold leading-[0.85] tracking-[-0.05em]">{f({ day: 'numeric' }, c.inicio)}</p>
                  <div className="pb-1">
                    <p className="text-lg font-semibold capitalize leading-tight">{f({ month: 'long' }, c.inicio)}</p>
                    <p className="text-sm text-white/70">{f({ year: 'numeric' }, c.inicio)}</p>
                  </div>
                  <div className="ml-auto pb-1 text-right">
                    <p className="text-3xl font-bold tracking-[-0.03em]">{hora(c.inicio)}</p>
                    <p className="text-xs text-white/70">hasta las {hora(c.fin)}</p>
                  </div>
                </div>
              </div>
              {/* Muesca del ticket */}
              <div className="relative h-0 border-t-2 border-dashed border-line">
                <span className="absolute -left-3 -top-3 size-6 rounded-full bg-[#e3e7f2]" />
                <span className="absolute -right-3 -top-3 size-6 rounded-full bg-[#e3e7f2]" />
              </div>
              <div className="space-y-3 px-6 py-5 text-sm">
                <Fila icono={Stethoscope}>{c.doctor}</Fila>
                {c.sede.direccion && (
                  <Fila icono={MapPin}>
                    {c.sede.direccion}{' '}
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.sede.direccion} ${c.sede.nombre}`)}`} target="_blank" rel="noreferrer"
                      className="font-semibold text-brand">Cómo llegar</a>
                  </Fila>
                )}
                {c.sede.horario && <Fila icono={Clock}>Atendemos {c.sede.horario}</Fila>}
              </div>
            </div>

            {/* Estado */}
            <Estado c={c} />

            {responder.error && <div className="mt-3"><Aviso>{(responder.error as ApiError).message}</Aviso></div>}

            {/* Acciones */}
            <AnimatePresence mode="wait">
              {panel === 'cambiar' ? (
                <Hoja key="cambiar" titulo="¿Cuándo te queda mejor?" cerrar={() => setPanel(null)}>
                  <p className="text-[13px] text-muted">Elige lo que prefieras y te escribiremos con una nueva fecha. Tu cita actual sigue reservada hasta que coordinemos.</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {PREFERENCIAS.map((p) => {
                      const on = prefs.includes(p);
                      return (
                        <button key={p} type="button" onClick={() => setPrefs(on ? prefs.filter((x) => x !== p) : [...prefs, p])}
                          className={cx('flex items-center gap-2 rounded-2xl px-3 py-3 text-left text-[13px] font-semibold ring-1 ring-inset transition',
                            on ? 'bg-brand text-white ring-brand' : 'bg-white ring-line')}>
                          <span className={cx('grid size-4 shrink-0 place-items-center rounded-full', on ? 'bg-white text-brand' : 'ring-1 ring-line')}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                          {p}
                        </button>
                      );
                    })}
                  </div>
                  <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={200} placeholder="¿Algo más? Por ejemplo: después de las 4 p. m."
                    className="mt-3 w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-brand" />
                  <Boton className="mt-3 w-full" cargando={responder.isPending} disabled={!prefs.length && nota.trim().length < 3}
                    onClick={() => responder.mutate({ respuesta: 'reprogramar', nota: [prefs.join(', '), nota.trim()].filter(Boolean).join(' · ') })}>
                    <CalendarClock className="size-4" /> Enviar pedido
                  </Boton>
                </Hoja>
              ) : panel === 'cancelar' ? (
                <Hoja key="cancelar" titulo="¿Cancelar tu cita?" cerrar={() => setPanel(null)}>
                  <p className="text-[13px] text-muted">Tu horario quedará libre para otro paciente. Si luego quieres una nueva cita, escríbenos.</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {MOTIVOS.map((m) => (
                      <button key={m} type="button" onClick={() => setNota(m)}
                        className={cx('rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset', nota === m ? 'bg-danger text-white ring-danger' : 'bg-white text-muted ring-line')}>{m}</button>
                    ))}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Boton variante="secundario" onClick={() => setPanel(null)}>Mantener cita</Boton>
                    <Boton className="!bg-danger" cargando={responder.isPending} onClick={() => responder.mutate({ respuesta: 'cancelar', nota: nota || undefined })}>Sí, cancelar</Boton>
                  </div>
                </Hoja>
              ) : activa && (
                <motion.div key="botones" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 space-y-2">
                  {c.puedeConfirmar && (
                    <Boton className="w-full !py-3.5 text-[15px]" cargando={responder.isPending} onClick={() => responder.mutate({ respuesta: 'confirmar' })}>
                      <CalendarCheck className="size-5" /> {c.estado === 'reprogramar' ? 'Mejor mantengo esta fecha' : 'Confirmar mi asistencia'}
                    </Boton>
                  )}
                  {c.puedeCambiar ? (
                    <div className="grid grid-cols-2 gap-2">
                      {c.estado !== 'reprogramar' && (
                        <Boton variante="secundario" onClick={() => setPanel('cambiar')}><CalendarClock className="size-4" /> Otra fecha</Boton>
                      )}
                      <Boton variante="secundario" className={cx(c.estado === 'reprogramar' && 'col-span-2')} onClick={() => { setNota(''); setPanel('cancelar'); }}>
                        <CalendarX2 className="size-4" /> Cancelar
                      </Boton>
                    </div>
                  ) : (
                    <p className="rounded-2xl bg-white/80 px-4 py-3 text-center text-[13px] text-muted">
                      Faltan menos de {c.horasLimite} horas. Si no puedes venir, avísanos por WhatsApp o llámanos.
                    </p>
                  )}
                  <button onClick={() => descargarIcs(c)} className="flex w-full items-center justify-center gap-2 py-2 text-[13px] font-semibold text-brand">
                    <CalendarPlus className="size-4" /> Agregar a mi calendario
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Contacto */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {wa && (
                <a href={wa} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-full bg-wa px-4 py-3 text-sm font-semibold text-white">
                  <MessageCircle className="size-4" /> WhatsApp
                </a>
              )}
              {c.sede.telefono && (
                <a href={`tel:${c.sede.telefono.replace(/[^\d+]/g, '')}`} className={cx('flex items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold ring-1 ring-line', !wa && 'col-span-2')}>
                  <Phone className="size-4" /> Llamar
                </a>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}

function Fila({ icono: Icono, children }: { icono: typeof Clock; children: ReactNode }) {
  return (
    <p className="flex items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-canvas text-muted"><Icono className="size-4" /></span>
      <span className="pt-1.5">{children}</span>
    </p>
  );
}

function Estado({ c }: { c: CitaPublica }) {
  const e: Record<EstadoCita, { icono: typeof Clock; clase: string; titulo: string; texto?: string }> = {
    pendiente: { icono: Clock, clase: 'bg-warn-soft text-warn', titulo: 'Falta que confirmes', texto: 'Cuéntanos si vendrás para reservar tu horario.' },
    confirmada: { icono: CheckCircle2, clase: 'bg-ok-soft text-ok', titulo: '¡Confirmada! Te esperamos', texto: 'Llega 10 minutos antes, por favor.' },
    reprogramar: { icono: CalendarClock, clase: 'bg-brand-soft text-brand', titulo: 'Recibimos tu pedido', texto: c.solicitud ? `“${c.solicitud}”. Te escribiremos para coordinar la nueva fecha.` : 'Te escribiremos para coordinar la nueva fecha.' },
    cancelada: { icono: CalendarX2, clase: 'bg-danger-soft text-danger', titulo: 'Esta cita fue cancelada', texto: 'Si quieres una nueva cita, escríbenos.' },
    en_consulta: { icono: Stethoscope, clase: 'bg-brand-soft text-brand', titulo: 'Estás en consulta' },
    atendida: { icono: CheckCircle2, clase: 'bg-ok-soft text-ok', titulo: 'Gracias por tu visita' },
    no_asistio: { icono: CalendarX2, clase: 'bg-canvas text-muted', titulo: 'No registramos tu asistencia', texto: 'Escríbenos para agendar otra fecha.' },
  };
  const x = e[c.estado];
  return (
    <motion.div key={c.estado} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
      className={cx('mt-4 flex items-start gap-3 rounded-3xl px-5 py-4', x.clase)}>
      <x.icono className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="text-[15px] font-bold">{x.titulo}</p>
        {x.texto && <p className="text-[13px] text-ink/70">{x.texto}</p>}
      </div>
    </motion.div>
  );
}

function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
      className="mt-4 rounded-[28px] bg-white p-5 shadow-[0_20px_50px_-30px_rgba(20,30,80,0.4)]">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{titulo}</h2>
        <button onClick={cerrar} aria-label="Cerrar" className="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-4" /></button>
      </div>
      {children}
    </motion.section>
  );
}
