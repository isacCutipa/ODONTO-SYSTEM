import { Copy, Plus, X } from 'lucide-react';
import { cx } from '../lib/formato';
import { DIAS_LARGOS, ORDEN_SEMANA, type Turno } from '../lib/horario';

const CLASE_HORA = 'h-9 w-[124px] rounded-lg border border-line bg-white px-2 text-sm tabular-nums outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';

/**
 * Horario semanal: cada día se activa o no, y puede tener uno o dos turnos (mañana y tarde).
 * Sirve para la clínica y para cada doctor.
 */
export function EditorHorario({ valor, onChange }: { valor: Turno[]; onChange: (t: Turno[]) => void }) {
  const delDia = (d: number) => valor.filter((t) => t.dia === d).sort((a, b) => a.desde.localeCompare(b.desde));
  const poner = (d: number, lista: Omit<Turno, 'dia'>[]) =>
    onChange([...valor.filter((t) => t.dia !== d), ...lista.map((t) => ({ ...t, dia: d }))]);
  const alternar = (d: number) => poner(d, delDia(d).length ? [] : [{ desde: '09:00', hasta: '13:00' }]);
  // Copia el horario del lunes a martes–viernes
  const copiarLunes = () => {
    const lunes = delDia(1);
    onChange([...valor.filter((t) => ![2, 3, 4, 5].includes(t.dia)), ...[2, 3, 4, 5].flatMap((d) => lunes.map((t) => ({ ...t, dia: d })))]);
  };

  return (
    <div className="space-y-1.5">
      {ORDEN_SEMANA.map((d) => {
        const turnos = delDia(d);
        const abierto = turnos.length > 0;
        return (
          <div key={d} className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-3 py-2 ring-1 ring-inset transition', abierto ? 'bg-white ring-line' : 'bg-transparent ring-transparent')}>
            <button type="button" role="switch" aria-checked={abierto} aria-label={`${DIAS_LARGOS[d]}: ${abierto ? 'atiende' : 'cerrado'}`} onClick={() => alternar(d)}
              className="flex w-32 items-center gap-2.5 text-left text-[13px] font-semibold">
              <span className={cx('relative h-5 w-9 shrink-0 rounded-full transition', abierto ? 'bg-ok' : 'bg-line')}>
                <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', abierto ? 'left-[18px]' : 'left-0.5')} />
              </span>
              <span className={abierto ? '' : 'text-muted'}>{DIAS_LARGOS[d]}</span>
            </button>
            {!abierto ? <span className="text-xs text-subtle">No atiende</span> : (
              <div className="flex flex-1 flex-wrap items-center gap-2">
                {turnos.map((t, i) => (
                  <span key={i} className="flex items-center gap-1.5">
                    {i > 0 && <span className="text-xs text-muted">y</span>}
                    <input type="time" value={t.desde} step={900} aria-label={`${DIAS_LARGOS[d]} desde`} className={CLASE_HORA}
                      onChange={(e) => poner(d, turnos.map((x, j) => (j === i ? { ...x, desde: e.target.value } : x)))} />
                    <span className="text-xs text-muted">a</span>
                    <input type="time" value={t.hasta} step={900} aria-label={`${DIAS_LARGOS[d]} hasta`} className={CLASE_HORA}
                      onChange={(e) => poner(d, turnos.map((x, j) => (j === i ? { ...x, hasta: e.target.value } : x)))} />
                    {turnos.length > 1 && (
                      <button type="button" onClick={() => poner(d, turnos.filter((_, j) => j !== i))} aria-label="Quitar turno"
                        className="rounded-full p-1 text-subtle hover:bg-canvas hover:text-danger"><X className="size-3.5" /></button>
                    )}
                  </span>
                ))}
                {turnos.length < 2 && (
                  <button type="button" onClick={() => poner(d, [...turnos, { desde: '15:00', hasta: '19:00' }])}
                    className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-soft">
                    <Plus className="size-3.5" /> Turno tarde
                  </button>
                )}
                {d === 1 && (
                  <button type="button" onClick={copiarLunes} className="ml-auto flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-muted hover:bg-canvas hover:text-ink">
                    <Copy className="size-3.5" /> Igual de martes a viernes
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
