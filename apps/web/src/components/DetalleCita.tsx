import { useMarca } from '../lib/marca';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban, CalendarCheck, CalendarClock, CalendarX2, ClipboardCheck, ClipboardX, Clock, History, MessageCircle, RotateCcw, Stethoscope, UserX, X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { LIBRES } from '../lib/citas';
import { cx, fechaLarga, hora, documento } from '../lib/formato';
import type { Cita, EstadoCita } from '../lib/tipos';
import { AccionAtencion } from './AccionAtencion';
import { NuevaCita } from './NuevaCita';
import { Avatar, Boton, CLASE_CAMPO, ESTADO_CITA, InsigniaCita, Portal } from './ui';

type Manual = 'pendiente' | 'confirmada' | 'cancelada' | 'no_asistio' | 'reprogramar';
const MOTIVOS_CANCELAR = ['El paciente avisó que no puede', 'No contestó ni confirmó', 'El doctor no está disponible', 'Se agendará más adelante'];
const fCuando = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const DESCRIPCION: Record<EstadoCita, string> = {
  pendiente: 'Aún no confirma su asistencia',
  confirmada: 'El paciente confirmó que viene',
  en_consulta: 'Está siendo atendido ahora',
  atendida: 'La atención ya se cerró',
  cancelada: 'El horario quedó libre',
  reprogramar: 'Hay que coordinar una nueva fecha',
  no_asistio: 'No vino a su cita; el horario quedó libre',
};
const PUNTO: Record<EstadoCita, string> = {
  pendiente: 'bg-warn', confirmada: 'bg-ok', en_consulta: 'bg-brand', atendida: 'bg-info',
  cancelada: 'bg-danger', reprogramar: 'bg-danger', no_asistio: 'bg-subtle',
};

/**
 * Todo lo de una cita en un lugar: confirmar, mover, cancelar con motivo, marcar que no vino o
 * volver a activarla. Cada cambio queda en el historial con quién lo hizo.
 */
export function DetalleCita({ cita: c, cerrar }: { cita: Cita; cerrar: () => void }) {
  const cliente = useQueryClient();
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [moviendo, setMoviendo] = useState(false);
  const [aviso, setAviso] = useState('');

  const cambiar = useMutation({
    mutationFn: (b: { estado: Manual; nota?: string }) => api<Cita>(`/citas/${c.id}/estado`, { method: 'PATCH', body: b }),
    onSuccess: (_r, b) => {
      refrescar(cliente, c.paciente.id);
      setCancelando(false);
      setAviso(b.estado === 'cancelada' ? 'Cita cancelada: el horario quedó libre.' : `Listo: ${ESTADO_CITA[b.estado].texto.toLowerCase()}.`);
      setTimeout(cerrar, 650);
    },
  });
  const error = cambiar.error as ApiError | null;

  const conAtencion = c.estado === 'en_consulta' || c.estado === 'atendida';
  const libre = LIBRES.includes(c.estado);
  const yaEmpezo = new Date(c.inicio) <= new Date();
  const duracion = Math.round((new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / 60_000);
  const telefono = (c.paciente.telefono ?? '').replace(/\D/g, '');
  const marca = useMarca();
  const wa = telefono.length >= 9 ? `https://wa.me/${telefono.length === 9 ? `51${telefono}` : telefono}?text=${encodeURIComponent(`Hola ${c.paciente.nombres.split(' ')[0]}, te escribimos de ${marca.nombre} por tu cita del ${fechaLarga(c.inicio).toLowerCase()} a las ${hora(c.inicio)}.`)}` : null;

  if (moviendo) return <NuevaCita reprogramar={c} cerrar={() => setMoviendo(false)} alListo={cerrar} />;

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/35 p-4 backdrop-blur-[3px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
        <motion.div initial={{ y: 16, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          onClick={(e) => e.stopPropagation()} className="w-full max-w-xl overflow-hidden rounded-[30px] bg-white shadow-2xl">
          <div className="h-1.5" style={{ background: c.doctor.color }} />

          {/* Paciente */}
          <header className="flex items-center gap-3 px-6 pb-4 pt-5">
            <Avatar nombre={`${c.paciente.nombres} ${c.paciente.apellidos}`} color={c.doctor.color} tamano={46} />
            <div className="min-w-0 flex-1">
              <Link to={`/pacientes/${c.paciente.id}`} onClick={cerrar} className="block truncate text-lg font-semibold tracking-[-0.02em] hover:text-brand">
                {c.paciente.nombres} {c.paciente.apellidos}
              </Link>
              <p className="text-xs text-muted">{documento(c.paciente)}{c.paciente.telefono && ` · ${c.paciente.telefono}`}</p>
            </div>
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" aria-label="Escribir por WhatsApp" title="Escribir por WhatsApp"
                className="grid size-10 place-items-center rounded-full bg-wa text-white transition hover:brightness-110"><MessageCircle className="size-5" /></a>
            )}
            <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>

          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 pb-6">
            {/* Cuándo */}
            <div className="flex items-center gap-4 rounded-3xl bg-canvas/80 px-5 py-4">
              <div className="text-center">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', month: 'short' }).format(new Date(c.inicio)).replace('.', '')}</p>
                <p className="text-3xl font-bold leading-none tracking-[-0.04em]">{new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric' }).format(new Date(c.inicio))}</p>
              </div>
              <span className="h-10 w-px bg-line" />
              <div className="min-w-0 flex-1">
                <p className={cx('text-[15px] font-bold', libre && 'text-muted line-through')}>{hora(c.inicio)} – {hora(c.fin)} <span className="font-normal text-muted">· {duracion} min</span></p>
                <p className="truncate text-[13px] text-muted">{c.motivo}</p>
                <p className="text-[12px] text-muted">{c.doctor.nombre}</p>
              </div>
              <AccionAtencion cita={c} />
            </div>

            {/* Estado */}
            <div className="flex items-center gap-3">
              <InsigniaCita estado={c.estado} />
              <span className="text-[13px] text-muted">{DESCRIPCION[c.estado]}</span>
            </div>

            {/* ¿Tiene historia clínica? Sin ella, al atender primero se llena */}
            {!conAtencion && !libre && c.paciente.historiaLista !== undefined && (
              c.paciente.historiaLista ? (
                <p className="flex items-center gap-2 rounded-2xl bg-ok-soft px-4 py-2.5 text-[13px] font-semibold text-ok">
                  <ClipboardCheck className="size-4" /> Historia clínica lista: el doctor puede atender de frente
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-warn-soft px-4 py-2.5">
                  <ClipboardX className="size-4 shrink-0 text-warn" />
                  <p className="min-w-0 flex-1 text-[13px]">
                    <b className="font-semibold text-warn">Aún no tiene historia clínica.</b>{' '}
                    <span className="text-muted">Llénala cuando llegue (toma un minuto) para que el doctor lo atienda sin esperar.</span>
                  </p>
                  <Link to={`/pacientes/${c.paciente.id}`} onClick={cerrar}
                    className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-ink ring-1 ring-line hover:ring-brand/40">Llenar historia</Link>
                </div>
              )
            )}

            {c.solicitud && !libre && (
              <div className="flex items-start gap-3 rounded-2xl bg-danger-soft px-4 py-3">
                <CalendarClock className="mt-0.5 size-5 shrink-0 text-danger" />
                <div className="flex-1">
                  <p className="text-[13px] font-bold text-danger">El paciente pidió otra fecha</p>
                  <p className="text-[13px]">“{c.solicitud}”</p>
                </div>
                <Boton chico onClick={() => setMoviendo(true)}>Reprogramar</Boton>
              </div>
            )}

            <AnimatePresence>
              {aviso && (
                <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-ok-soft px-4 py-2.5 text-[13px] font-semibold text-ok">{aviso}</motion.p>
              )}
            </AnimatePresence>

            {/* Acciones */}
            {conAtencion ? (
              <p className="flex items-center gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-[13px] text-brand">
                <Stethoscope className="size-4" /> Esta cita ya tiene su atención; se maneja desde ahí.
              </p>
            ) : cancelando ? (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 rounded-3xl bg-danger-soft/60 p-4 ring-1 ring-danger/20">
                <p className="text-[14px] font-bold text-danger">¿Por qué se cancela?</p>
                <div className="flex flex-wrap gap-1.5">
                  {MOTIVOS_CANCELAR.map((m) => (
                    <button key={m} type="button" onClick={() => setMotivo(m)}
                      className={cx('rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1 ring-inset transition',
                        motivo === m ? 'bg-danger text-white ring-danger' : 'bg-white text-muted ring-line hover:text-ink')}>{m}</button>
                  ))}
                </div>
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="U otro motivo…" className={CLASE_CAMPO} autoFocus />
                <p className="text-[11.5px] text-muted">Lo agendado del plan vuelve a quedar por agendar. Puedes reactivar la cita después si hace falta.</p>
                <div className="flex justify-end gap-2">
                  <Boton chico variante="secundario" onClick={() => setCancelando(false)}>Volver</Boton>
                  <Boton chico className="!bg-danger" cargando={cambiar.isPending} disabled={motivo.trim().length < 3}
                    onClick={() => cambiar.mutate({ estado: 'cancelada', nota: motivo })}><Ban className="size-3.5" /> Cancelar cita</Boton>
                </div>
              </motion.div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {libre ? (
                  <Accion icono={RotateCcw} tono="brand" titulo="Volver a activar" sub="Queda pendiente, en el mismo horario"
                    cargando={cambiar.isPending} onClick={() => cambiar.mutate({ estado: 'pendiente' })} />
                ) : c.estado !== 'confirmada' ? (
                  <Accion icono={CalendarCheck} tono="ok" titulo="Confirmar" sub="Confirmó por teléfono o en persona"
                    cargando={cambiar.isPending && cambiar.variables?.estado === 'confirmada'} onClick={() => cambiar.mutate({ estado: 'confirmada' })} />
                ) : (
                  <Accion icono={Clock} tono="warn" titulo="Volver a pendiente" sub="Aún hay que confirmarla"
                    cargando={cambiar.isPending && cambiar.variables?.estado === 'pendiente'} onClick={() => cambiar.mutate({ estado: 'pendiente' })} />
                )}
                <Accion icono={CalendarClock} tono="brand" titulo="Reprogramar" sub="Otro día, hora o doctor" onClick={() => setMoviendo(true)} />
                {!libre && (
                  <Accion icono={CalendarX2} tono="danger" titulo="Cancelar" sub="Libera el horario" onClick={() => { setMotivo(''); setCancelando(true); }} />
                )}
                {!libre && yaEmpezo && (
                  <Accion icono={UserX} tono="neutro" titulo="No asistió" sub="No vino y no avisó"
                    cargando={cambiar.isPending && cambiar.variables?.estado === 'no_asistio'} onClick={() => cambiar.mutate({ estado: 'no_asistio' })} />
                )}
                {!libre && !yaEmpezo && c.estado !== 'reprogramar' && (
                  <Accion icono={CalendarClock} tono="neutro" titulo="Pidió otra fecha" sub="Para reprogramarla luego"
                    cargando={cambiar.isPending && cambiar.variables?.estado === 'reprogramar'} onClick={() => cambiar.mutate({ estado: 'reprogramar' })} />
                )}
              </div>
            )}
            {error && <p className="text-[13px] font-semibold text-danger">{error.message}</p>}

            {/* Historial */}
            {!!c.historial?.length && (
              <section>
                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-subtle"><History className="size-3.5" /> Historial</p>
                <ol className="relative space-y-2.5 pl-5 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-px before:bg-line">
                  {[...c.historial].reverse().map((m, i) => (
                    <li key={i} className="relative text-[12.5px]">
                      <span className={cx('absolute -left-5 top-1 size-[11px] rounded-full ring-2 ring-white', PUNTO[m.estado])} />
                      <p>
                        <b className="font-semibold">{m.nota === 'Cita creada' ? 'Cita creada' : m.de ? 'Reprogramada' : ESTADO_CITA[m.estado].texto}</b>
                        <span className="text-muted"> · {m.por === 'Paciente' ? 'el paciente, desde su enlace' : m.por} · {fCuando.format(new Date(m.en))}</span>
                      </p>
                      {m.de && <p className="text-muted">Antes: {fechaLarga(m.de)} a las {hora(m.de)}</p>}
                      {m.nota && m.nota !== 'Cita creada' && m.nota !== 'Reprogramada' && <p className="text-muted">“{m.nota}”</p>}
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        </motion.div>
      </motion.div>
    </Portal>
  );
}

const TONO_ACCION = {
  ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger',
  brand: 'bg-brand-soft text-brand', neutro: 'bg-canvas text-muted',
};
function Accion({ icono: Icono, tono, titulo, sub, onClick, cargando }: {
  icono: typeof Ban; tono: keyof typeof TONO_ACCION; titulo: string; sub: string; onClick: () => void; cargando?: boolean;
}): ReactNode {
  return (
    <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={onClick} disabled={cargando}
      className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 ring-line transition hover:shadow-md disabled:opacity-60">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', TONO_ACCION[tono])}>
        <Icono className={cx('size-5', cargando && 'animate-pulse')} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-bold">{titulo}</span>
        <span className="block text-[11.5px] leading-tight text-muted">{sub}</span>
      </span>
    </motion.button>
  );
}

export function refrescar(cliente: ReturnType<typeof useQueryClient>, pacienteId: number) {
  for (const k of ['citas', 'resumen', 'recordatorios']) cliente.invalidateQueries({ queryKey: [k] });
  cliente.invalidateQueries({ queryKey: ['plan', pacienteId] });
}
