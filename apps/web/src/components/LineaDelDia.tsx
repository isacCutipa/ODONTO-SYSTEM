import { ArrowRight, ClipboardX, Clock, Settings2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LIBRES } from '../lib/citas';
import { cx, hora, documento } from '../lib/formato';
import type { Cita, Doctor } from '../lib/tipos';
import { AccionAtencion } from './AccionAtencion';
import { DetalleCita } from './DetalleCita';
import { Avatar, Boton, ESTADO_CITA, InsigniaCita } from './ui';

/** Colores de cada bloque según el estado de la cita (mismo tono que sus insignias). */
const BLOQUE: Record<string, string> = {
  ok: 'bg-ok-soft text-ok ring-ok/30', warn: 'bg-warn-soft text-warn ring-warn/30',
  danger: 'bg-danger-soft text-danger ring-danger/30',
  info: 'bg-info-soft text-info ring-info/30', brand: 'bg-brand text-white ring-brand',
  neutro: 'bg-canvas text-muted ring-line',
};

/** Minutos desde la medianoche, en hora de Lima. */
const minutosDe = (iso: string) => { const [h, m] = hora(iso).split(':').map(Number); return h * 60 + m; };
const minutosAhora = () => minutosDe(new Date().toISOString());

/**
 * Línea de tiempo del día: una franja por doctor, cada cita como un bloque de color
 * y una línea roja con la hora actual. Al hacer clic en una cita se ve su detalle.
 */
export function LineaDelDia({ citas, doctores }: { citas: Cita[]; doctores: Doctor[] }) {
  const [ahora, setAhora] = useState(minutosAhora);
  const [elegidaId, setElegidaId] = useState<number | null>(null);
  const [gestionar, setGestionar] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setAhora(minutosAhora()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Rango visible: de 8:00 a 18:00, ampliado si hay citas antes o después
  const inicio = Math.min(8 * 60, ...citas.map((c) => Math.floor(minutosDe(c.inicio) / 60) * 60));
  const fin = Math.max(18 * 60, ...citas.map((c) => Math.ceil(minutosDe(c.fin) / 60) * 60));
  const pos = (min: number) => ((min - inicio) / (fin - inicio)) * 100;
  const horas = Array.from({ length: (fin - inicio) / 60 + 1 }, (_, i) => inicio / 60 + i);
  const elegida = citas.find((c) => c.id === elegidaId) ?? null;
  const ahoraVisible = ahora >= inicio && ahora <= fin;

  // Solo los doctores que tienen citas hoy, o todos si ninguno tiene
  const conCitas = doctores.filter((d) => citas.some((c) => c.doctor.id === d.id));
  const franjas = conCitas.length ? conCitas : doctores;

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1.5">
        {(['atendida', 'en_consulta', 'confirmada', 'pendiente', 'reprogramar', 'cancelada'] as const).map((e) => (
          <span key={e} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <span className={cx('size-2.5 rounded-[3px] ring-1', BLOQUE[ESTADO_CITA[e].tono])} />
            {ESTADO_CITA[e].texto}
          </span>
        ))}
      </div>

      {/* En el celular la línea se desliza de lado para que las horas no se amontonen */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1 pt-6 -mt-6">
      <div className="grid min-w-[680px] grid-cols-[150px_minmax(0,1fr)] items-center gap-x-4 gap-y-3 md:min-w-0 md:grid-cols-[180px_minmax(0,1fr)]">
        {/* Regla de horas */}
        <div />
        <div className="relative h-4 text-[11px] font-medium text-subtle">
          {horas.map((h, i) => (
            <span key={h} className={cx('absolute transition-opacity', ahoraVisible && Math.abs(h * 60 - ahora) < 28 && 'opacity-0')} style={{
              left: `${pos(h * 60)}%`, transform: `translateX(${i === 0 ? '0' : i === horas.length - 1 ? '-100%' : '-50%'})`,
            }}>{h}:00</span>
          ))}
        </div>

        {franjas.map((d, fila) => {
          const suyas = citas.filter((c) => c.doctor.id === d.id);
          return [
            <div key={`n${d.id}`} className="flex min-w-0 items-center gap-2.5">
              <Avatar nombre={d.nombre} color={d.color} tamano={32} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{d.nombre}</p>
                <p className="text-[11px] text-muted">{suyas.length} {suyas.length === 1 ? 'cita' : 'citas'}</p>
              </div>
            </div>,
            <div key={`f${d.id}`} className="relative h-14 rounded-xl bg-canvas">
              {/* Líneas de cada hora */}
              {horas.slice(1, -1).map((h) => (
                <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: `${pos(h * 60)}%` }} />
              ))}
              {suyas.map((c, i) => {
                const ini = minutosDe(c.inicio), dur = minutosDe(c.fin) - ini;
                const e = ESTADO_CITA[c.estado];
                return (
                  <motion.button key={c.id} type="button"
                    initial={{ opacity: 0, scaleX: 0.6 }} animate={{ opacity: 1, scaleX: 1 }}
                    transition={{ delay: 0.04 * i + 0.08 * fila, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    whileHover={{ y: -2 }}
                    onClick={() => setElegidaId(elegidaId === c.id ? null : c.id)}
                    title={`${hora(c.inicio)} – ${hora(c.fin)} · ${c.paciente.nombres} ${c.paciente.apellidos} · ${c.motivo} · ${e.texto}`}
                    className={cx(
                      'absolute inset-y-1.5 origin-left overflow-hidden rounded-lg text-left ring-1 ring-inset',
                      dur <= 30 ? 'px-1' : 'px-2',
                      BLOQUE[e.tono], LIBRES.includes(c.estado) && 'line-through opacity-60', elegidaId === c.id && '!ring-2 !ring-ink',
                    )}
                    style={{ left: `${pos(ini)}%`, width: `calc(${pos(inicio + dur)}% - 3px)` }}>
                    <span className={cx('block font-bold leading-tight', dur <= 30 ? 'overflow-hidden text-clip whitespace-nowrap text-[11px]' : 'truncate text-[12px]')}>
                      {c.paciente.nombres.split(' ')[0]}
                    </span>
                    {dur >= 45 && <span className="block truncate text-[10px] font-medium leading-tight opacity-80">{hora(c.inicio)}</span>}
                  </motion.button>
                );
              })}
              {ahoraVisible && (
                <span className="pointer-events-none absolute -inset-y-1.5 z-10 w-0.5 rounded bg-danger" style={{ left: `${pos(ahora)}%` }}>
                  {fila === 0 && (
                    <span className="absolute -top-[22px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-danger px-1.5 py-px text-[10px] font-bold text-white">
                      Ahora {String(Math.floor(ahora / 60)).padStart(2, '0')}:{String(ahora % 60).padStart(2, '0')}
                    </span>
                  )}
                </span>
              )}
            </div>,
          ];
        })}
      </div>
      </div>

      {/* Detalle de la cita elegida */}
      <div className="mt-5 flex min-h-[68px] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line px-4 py-3">
        {elegida ? (
          <>
            <Avatar nombre={`${elegida.paciente.nombres} ${elegida.paciente.apellidos}`} color={elegida.doctor.color} tamano={40} />
            <div className="min-w-0 flex-1">
              <Link to={`/pacientes/${elegida.paciente.id}`} className="text-[15px] font-bold hover:text-brand">
                {elegida.paciente.nombres} {elegida.paciente.apellidos}
              </Link>
              <p className="truncate text-[13px] text-muted">
                {hora(elegida.inicio)} – {hora(elegida.fin)} · {elegida.motivo} · {elegida.doctor.nombre} · {documento(elegida.paciente)}
              </p>
            </div>
            <InsigniaCita estado={elegida.estado} />
            {elegida.paciente.historiaLista === false && !LIBRES.includes(elegida.estado) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-[11.5px] font-semibold text-warn"><ClipboardX className="size-3.5" /> Sin historia</span>
            )}
            <Boton chico variante="secundario" onClick={() => setGestionar(true)}><Settings2 className="size-3.5" /> Gestionar</Boton>
            <AccionAtencion cita={elegida} />
            <Link to={`/pacientes/${elegida.paciente.id}`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-muted hover:text-brand">
              Historia <ArrowRight className="size-3.5" />
            </Link>
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Clock className="size-4" /> Haz clic en una cita para ver el detalle y atenderla.
          </p>
        )}
      </div>
      <AnimatePresence>{gestionar && elegida && <DetalleCita cita={elegida} cerrar={() => setGestionar(false)} />}</AnimatePresence>
    </div>
  );
}
