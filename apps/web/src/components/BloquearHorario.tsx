import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { consultas } from '../lib/consultas';
import { cx, mediodia } from '../lib/formato';
import { SelectorFecha } from './Calendario';
import { Aviso, Avatar, Boton, Portal } from './ui';

const MOTIVOS = ['Vacaciones', 'Congreso o curso', 'Almuerzo', 'Permiso personal', 'Feriado', 'Otro'];
const fCorto = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const corto = (d: string) => { const t = fCorto.format(new Date(mediodia(d))); return t.charAt(0).toUpperCase() + t.slice(1); };
const sumarDia = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Bloquear un horario: nadie puede agendar ahí (un doctor o toda la clínica). Las citas que ya existían se avisan, no se borran. */
export function BloquearHorario({ dia, doctorId: doctorInicial, cerrar }: { dia: string; doctorId?: number | null; cerrar: () => void }) {
  const cliente = useQueryClient();
  const doctores = useQuery(consultas.doctores());
  const [doctorId, setDoctorId] = useState<number | null>(doctorInicial ?? null);
  const [motivo, setMotivo] = useState('Vacaciones');
  const [otro, setOtro] = useState('');
  const [desde, setDesde] = useState(dia);
  const [hasta, setHasta] = useState(dia);
  const [todoElDia, setTodoElDia] = useState(true);
  const [horas, setHoras] = useState({ desde: '13:00', hasta: '14:00' });
  const [afectadas, setAfectadas] = useState<string[] | null>(null);

  const elegirMotivo = (m: string) => {
    setMotivo(m);
    if (m === 'Almuerzo') { setTodoElDia(false); setHasta(desde); setHoras({ desde: '13:00', hasta: '14:00' }); }
    if (m === 'Vacaciones' || m === 'Feriado') setTodoElDia(true);
  };
  const guardar = useMutation({
    mutationFn: () => api<{ citasAfectadas: string[] }>('/bloqueos', {
      body: {
        doctorId, motivo: motivo === 'Otro' ? otro.trim() || 'Otro' : motivo,
        inicio: `${desde}T${todoElDia ? '00:00' : horas.desde}:00-05:00`,
        fin: todoElDia ? `${sumarDia(hasta)}T00:00:00-05:00` : `${hasta}T${horas.hasta}:00-05:00`,
      },
    }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['citas'] });
      if (r.citasAfectadas.length) setAfectadas(r.citasAfectadas); else cerrar();
    },
  });
  const error = guardar.error as ApiError | null;
  const valido = todoElDia || (desde === hasta ? horas.hasta > horas.desde : true);

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onMouseDown={cerrar}>
        <motion.div role="dialog" aria-modal="true" aria-labelledby="bloquear-titulo" onMouseDown={(e) => e.stopPropagation()}
          initial={{ y: 14, scale: 0.97 }} animate={{ y: 0, scale: 1 }}
          className="w-full max-w-lg overflow-visible rounded-3xl bg-white shadow-2xl">
          <header className="flex items-center gap-3 border-b border-line px-6 py-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-canvas text-ink"><Ban className="size-5" /></span>
            <div className="flex-1">
              <h2 id="bloquear-titulo" className="text-lg font-bold">Bloquear horario</h2>
              <p className="text-xs text-muted">Nadie podrá agendar en ese tiempo</p>
            </div>
            <button onClick={cerrar} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>

          {afectadas ? (
            <div className="space-y-4 px-6 py-5">
              <Aviso tono="warn">
                <span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  Listo, quedó bloqueado. Pero ya había {afectadas.length} cita{afectadas.length === 1 ? '' : 's'} en ese tiempo: no se borraron, muévelas o avísales a los pacientes.
                </span>
              </Aviso>
              <ul className="space-y-1 text-sm">{afectadas.map((a) => <li key={a} className="rounded-xl bg-canvas px-3 py-2 font-semibold">{a}</li>)}</ul>
              <Boton className="w-full" onClick={cerrar}>Entendido</Boton>
            </div>
          ) : (
            <div className="space-y-5 px-6 py-5">
              <section>
                <p className="mb-2 text-[13px] font-semibold">¿Para quién?</p>
                <div className="flex flex-wrap gap-1.5">
                  <Chip activo={doctorId === null} onClick={() => setDoctorId(null)}>Toda la clínica</Chip>
                  {doctores.data?.map((d) => (
                    <Chip key={d.id} activo={doctorId === d.id} onClick={() => setDoctorId(d.id)}>
                      <Avatar nombre={d.nombre} color={d.color} tamano={18} /> {d.nombre}
                    </Chip>
                  ))}
                </div>
              </section>
              <section>
                <p className="mb-2 text-[13px] font-semibold">Motivo</p>
                <div className="flex flex-wrap gap-1.5">{MOTIVOS.map((m) => <Chip key={m} activo={motivo === m} onClick={() => elegirMotivo(m)}>{m}</Chip>)}</div>
                {motivo === 'Otro' && <input value={otro} onChange={(e) => setOtro(e.target.value)} maxLength={120} placeholder="Escribe el motivo" autoFocus
                  className="mt-2 h-10 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-brand" />}
              </section>
              <section className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold">Desde</p>
                  <SelectorFecha valor={desde} alinear="izquierda" alElegir={(d) => { setDesde(d); if (d > hasta || !todoElDia) setHasta(d); }}
                    className="flex h-10 w-full items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold">{corto(desde)}</SelectorFecha>
                </div>
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold">Hasta</p>
                  <SelectorFecha valor={hasta} minimo={desde} alinear="derecha" alElegir={setHasta}
                    className="flex h-10 w-full items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold">{corto(hasta)}</SelectorFecha>
                </div>
              </section>
              <section>
                <label className="flex items-center gap-2 text-[13px] font-semibold">
                  <input type="checkbox" checked={todoElDia} onChange={(e) => setTodoElDia(e.target.checked)} className="size-4 accent-[var(--color-brand)]" /> Todo el día
                </label>
                {!todoElDia && (
                  <div className="mt-2 flex items-center gap-2 text-sm">
                    <input type="time" step={900} value={horas.desde} onChange={(e) => setHoras((h) => ({ ...h, desde: e.target.value }))} aria-label="Hora de inicio"
                      className="h-10 rounded-xl border border-line px-3 outline-none focus:border-brand" />
                    <span className="text-muted">a</span>
                    <input type="time" step={900} value={horas.hasta} onChange={(e) => setHoras((h) => ({ ...h, hasta: e.target.value }))} aria-label="Hora de fin"
                      className="h-10 rounded-xl border border-line px-3 outline-none focus:border-brand" />
                    {desde !== hasta && <span className="text-xs text-muted">(desde el {corto(desde)} a esa hora hasta el {corto(hasta)})</span>}
                  </div>
                )}
                {motivo === 'Almuerzo' && <p className="mt-2 text-xs text-muted">Si el almuerzo es todos los días, mejor ponlo en el horario (Configuración): mañana y tarde.</p>}
              </section>
              {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
              <div className="flex justify-end gap-2">
                <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
                <Boton disabled={!valido} cargando={guardar.isPending} onClick={() => guardar.mutate()}><Ban className="size-4" /> Bloquear</Boton>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </Portal>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition', activo ? 'bg-ink text-white' : 'bg-white ring-1 ring-inset ring-line hover:bg-canvas')}>
      {children}
    </button>
  );
}
