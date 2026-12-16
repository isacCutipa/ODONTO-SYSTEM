import { useQuery } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, ChevronDown, Stethoscope } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { consultas } from '../lib/consultas';
import { cx, hora } from '../lib/formato';
import { aMinutos, type Turno } from '../lib/horario';

/** Minutos desde que empezó, en texto corto. */
function transcurrido(inicio: string) {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(inicio)) / 60_000));
  if (m >= 12 * 60) return `abierta desde el ${new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short' }).format(new Date(inicio))}`;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Minuto del día (Lima) en que cierra hoy la clínica; si no hay horario, a las 20:00. */
function cierreDeHoy(turnos: Turno[] | undefined) {
  const dia = new Date(Date.now() - 5 * 3600_000).getUTCDay();
  const hoy = (turnos ?? []).filter((t) => t.dia === dia);
  return hoy.length ? Math.max(...hoy.map((t) => aMinutos(t.hasta))) : 20 * 60;
}
const minutoAhora = () => { const l = new Date(Date.now() - 5 * 3600_000); return l.getUTCHours() * 60 + l.getUTCMinutes(); };

/**
 * Botón flotante que aparece en todo el sistema mientras haya una atención abierta:
 * si el doctor sale de la atención, con un clic vuelve a ella. No se muestra dentro de esa misma atención.
 */
export function ContinuarAtencion() {
  const { data } = useQuery(consultas.atencionesEnCurso());
  const clinica = useQuery(consultas.clinica());
  const ubicacion = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  useEffect(() => setAbierto(false), [ubicacion.pathname]);

  const dentro = (pacienteId: number) => ubicacion.pathname === `/pacientes/${pacienteId}`;
  const lista = (data ?? []).filter((a) => !dentro(a.pacienteId));
  const principal = lista[0];
  // Desde 30 minutos antes de cerrar la clínica, el botón avisa que hay que cerrar la atención
  const porCerrar = minutoAhora() >= cierreDeHoy(clinica.data?.turnos) - 30;

  return (
    <AnimatePresence>
      {principal && (
        <motion.div key="continuar" initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="fixed bottom-[84px] right-4 z-40 w-[calc(100vw-2rem)] max-w-[360px] md:bottom-6 md:right-6">
          <AnimatePresence>
            {abierto && lista.length > 1 && (
              <motion.ul initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                className="mb-2 overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-line">
                {lista.slice(1).map((a) => (
                  <li key={a.id}>
                    <Link to={`/pacientes/${a.pacienteId}?atencion=${a.id}`} className="flex items-center gap-3 px-4 py-3 text-[13px] hover:bg-canvas">
                      <span className="size-2 rounded-full bg-danger" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{a.paciente.nombres} {a.paciente.apellidos.split(' ')[0]}</span>
                        <span className="text-[11px] text-muted">{a.doctor.nombre} · desde las {hora(a.inicio)}</span>
                      </span>
                      <ArrowRight className="size-4 text-brand" />
                    </Link>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
          {porCerrar && (
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              className="mb-2 flex items-start gap-2 rounded-2xl bg-warn-soft px-3.5 py-2.5 text-[12px] font-semibold leading-snug text-warn shadow-lg ring-1 ring-warn/20">
              <AlarmClock className="mt-px size-4 shrink-0" />
              <span>
                {lista.length === 1 ? 'Tienes 1 atención sin cerrar.' : `Tienes ${lista.length} atenciones sin cerrar.`} Ciérrala antes de irte;
                si no, se cerrará sola mañana con lo que se haya registrado.
              </span>
            </motion.p>
          )}
          <div className={cx('flex items-center gap-1 rounded-[22px] p-1.5 text-white shadow-2xl', porCerrar ? 'bg-[#8a3c00] shadow-warn/30' : 'bg-ink shadow-ink/30')}>
            <Link to={`/pacientes/${principal.pacienteId}?atencion=${principal.id}`}
              className="group flex min-w-0 flex-1 items-center gap-3 rounded-[18px] px-2.5 py-2 transition hover:bg-white/10">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white/10">
                <Stethoscope className="size-5" />
                <span className="absolute right-1.5 top-1.5 size-2.5 animate-pulse rounded-full bg-[#ff5a5a] ring-2 ring-ink" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold text-white/60">Atención en curso · {transcurrido(principal.inicio)}</span>
                <span className="block truncate text-sm font-bold">{principal.paciente.nombres.split(' ')[0]} {principal.paciente.apellidos.split(' ')[0]}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink transition group-hover:gap-2">
                Continuar <ArrowRight className="size-3.5" />
              </span>
            </Link>
            {lista.length > 1 && (
              <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label={`Ver las otras ${lista.length - 1} atenciones abiertas`}
                className="flex h-full shrink-0 items-center gap-0.5 rounded-[18px] px-2 py-3 text-xs font-bold text-white/80 hover:bg-white/10">
                +{lista.length - 1}<ChevronDown className={cx('size-3.5 transition', abierto && 'rotate-180')} />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
