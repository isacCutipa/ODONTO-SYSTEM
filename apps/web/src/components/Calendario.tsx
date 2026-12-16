import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { consultas } from '../lib/consultas';
import { cx, diaLima, mediodia } from '../lib/formato';

const TZ = 'America/Lima';
const fMes = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, month: 'long' });
const fDiaSemana = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long' });
const fDiaMes = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: 'numeric', month: 'long' });
const SEMANA = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Suma meses a 'AAAA-MM'. */
function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Días que se ven en la grilla del mes: de lunes a domingo, con los bordes del mes anterior y siguiente. */
function grilla(mes: string): string[] {
  const [a, m] = mes.split('-').map(Number);
  const vacios = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7; // lunes = 0
  const inicio = Date.UTC(a, m - 1, 1 - vacios);
  const semanas = Math.ceil((vacios + new Date(Date.UTC(a, m, 0)).getUTCDate()) / 7);
  return Array.from({ length: semanas * 7 }, (_, i) => new Date(inicio + i * 86_400_000).toISOString().slice(0, 10));
}

/** Días entre dos fechas AAAA-MM-DD. */
export const diasEntre = (de: string, a: string) => Math.round((Date.parse(a) - Date.parse(de)) / 86_400_000);
const sumarDias = (dia: string, n: number) => new Date(Date.parse(dia) + n * 86_400_000).toISOString().slice(0, 10);

/** Cuánto se llena un día: 0 libre, 1 tranquilo, 2 movido, 3 lleno. */
const nivel = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : 3);
const FONDO_NIVEL = ['', 'bg-brand-soft', 'bg-brand/20', 'bg-coral/25'];
const PUNTO_NIVEL = ['', 'bg-brand/60', 'bg-brand', 'bg-coral'];

interface PropsCalendario {
  valor: string;
  alElegir: (dia: string) => void;
  /** Días anteriores a este quedan deshabilitados. */
  minimo?: string;
  /** Muestra cuántas citas hay cada día (de esta sede). */
  sedeId?: number | 'todas';
}

/** Calendario de un mes: cabecera con el día elegido, días coloreados según lo cargados que están y atajos. */
export function Calendario({ valor, alElegir, minimo, sedeId }: PropsCalendario) {
  const [mes, setMes] = useState(valor.slice(0, 7));
  const [sentido, setSentido] = useState(0);
  useEffect(() => setMes(valor.slice(0, 7)), [valor]);
  const conteo = useQuery({ ...consultas.citasMes(mes, sedeId ?? 'todas'), enabled: sedeId !== undefined });
  const hoy = diaLima();
  const ir = (n: number) => { setSentido(n); setMes((m) => moverMes(m, n)); };
  const conCitas = sedeId !== undefined;
  const totalMes = Object.entries(conteo.data ?? {}).filter(([d]) => d.startsWith(mes)).reduce((s, [, n]) => s + n, 0);
  const citasDelElegido = conteo.data?.[valor] ?? 0;
  const atajos = [
    { texto: 'Hoy', dia: hoy },
    { texto: 'Mañana', dia: sumarDias(hoy, 1) },
    { texto: 'En 1 semana', dia: sumarDias(hoy, 7) },
    { texto: 'En 1 mes', dia: sumarDias(hoy, 30) },
  ].filter((a) => !minimo || a.dia >= minimo);

  return (
    <div className="w-[340px] select-none overflow-hidden rounded-[22px] bg-white">
      {/* Cabecera: el día elegido en grande */}
      <div className="relative overflow-hidden bg-gradient-to-br from-brand to-brand-dark px-5 pb-4 pt-4 text-white">
        <div className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-16 right-16 size-28 rounded-full bg-white/5" />
        <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{mayuscula(fDiaSemana.format(new Date(mediodia(valor))))}</p>
        <p className="mt-0.5 text-[26px] font-extrabold leading-tight tracking-tight">{fDiaMes.format(new Date(mediodia(valor)))}</p>
        <p className="mt-1 text-xs font-medium text-white/80">
          {valor.slice(0, 4)}
          {conCitas && ` · ${citasDelElegido ? `${citasDelElegido} cita${citasDelElegido > 1 ? 's' : ''}` : 'sin citas'}`}
          {valor === hoy && ' · hoy'}
        </p>
      </div>

      <div className="px-4 pb-4 pt-3">
        {/* Navegación del mes */}
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => ir(-1)} aria-label="Mes anterior" className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-canvas hover:text-ink"><ChevronLeft className="size-4" /></button>
          <div className="text-center leading-tight">
            <p className="text-sm font-bold">{mayuscula(fMes.format(new Date(mediodia(`${mes}-15`))))} <span className="font-medium text-subtle">{mes.slice(0, 4)}</span></p>
            {conCitas && <p className="text-[11px] font-medium text-muted">{totalMes} cita{totalMes === 1 ? '' : 's'} este mes</p>}
          </div>
          <button type="button" onClick={() => ir(1)} aria-label="Mes siguiente" className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-canvas hover:text-ink"><ChevronRight className="size-4" /></button>
        </div>

        <div className="grid grid-cols-7 text-center">
          {SEMANA.map((d, i) => <span key={d} className={cx('pb-1.5 text-[11px] font-bold', i >= 5 ? 'text-coral' : 'text-subtle')}>{d}</span>)}
        </div>

        <AnimatePresence mode="popLayout" initial={false} custom={sentido}>
          <motion.div key={mes} custom={sentido}
            initial={{ opacity: 0, x: sentido * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: sentido * -40 }}
            transition={{ duration: 0.2, ease: 'easeOut' }} className="grid grid-cols-7 gap-1">
            {grilla(mes).map((d) => {
              const fuera = d.slice(0, 7) !== mes;
              const bloqueado = !!minimo && d < minimo;
              const n = conteo.data?.[d] ?? 0;
              const lv = fuera ? 0 : nivel(n);
              const elegido = d === valor;
              const esHoy = d === hoy;
              const finde = [5, 6].includes((new Date(mediodia(d)).getUTCDay() + 6) % 7);
              return (
                <motion.button key={d} type="button" disabled={bloqueado} onClick={() => alElegir(d)}
                  whileHover={bloqueado ? undefined : { scale: 1.08 }} whileTap={bloqueado ? undefined : { scale: 0.94 }}
                  aria-label={`${d}${n ? `, ${n} cita${n > 1 ? 's' : ''}` : ''}`} aria-pressed={elegido}
                  title={n ? `${n} cita${n > 1 ? 's' : ''}` : undefined}
                  className={cx('relative flex h-11 flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-semibold leading-none transition-colors',
                    elegido ? 'bg-brand text-white shadow-lg shadow-brand/30' : FONDO_NIVEL[lv],
                    !elegido && esHoy && 'ring-2 ring-inset ring-brand text-brand',
                    !elegido && !esHoy && (fuera ? 'text-subtle/60' : finde ? 'text-coral' : 'text-ink'),
                    !elegido && !bloqueado && !lv && 'hover:bg-canvas',
                    bloqueado && 'cursor-not-allowed opacity-25')}>
                  {Number(d.slice(8))}
                  {/* Un punto por cita, hasta 3 */}
                  <span className="flex h-1.5 items-center gap-0.5">
                    {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                      <span key={i} className={cx('size-1.5 rounded-full', elegido ? 'bg-white' : PUNTO_NIVEL[lv] || 'bg-subtle')} />
                    ))}
                  </span>
                  {n > 3 && !fuera && (
                    <span className={cx('absolute -right-0.5 -top-1 rounded-full px-1 text-[9px] font-bold leading-[14px] shadow-sm',
                      elegido ? 'bg-white text-brand' : 'bg-coral text-white')}>{n}</span>
                  )}
                </motion.button>
              );
            })}
          </motion.div>
        </AnimatePresence>

        {/* Atajos */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
          {atajos.map((a) => (
            <button key={a.texto} type="button" onClick={() => alElegir(a.dia)}
              className={cx('rounded-full px-3 py-1 text-xs font-semibold transition', valor === a.dia ? 'bg-brand text-white' : 'bg-canvas text-ink hover:bg-brand-soft hover:text-brand')}>
              {a.texto}
            </button>
          ))}
        </div>

        {conCitas && (
          <div className="mt-3 flex items-center justify-between text-[11px] font-medium text-muted">
            {[['Libre', 'bg-white ring-1 ring-line'], ['Tranquilo', 'bg-brand-soft'], ['Movido', 'bg-brand/20'], ['Lleno', 'bg-coral/25']].map(([t, c]) => (
              <span key={t} className="flex items-center gap-1.5"><span className={cx('size-3 rounded', c)} />{t}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Botón que abre el calendario en un recuadro flotante. */
export function SelectorFecha({ valor, alElegir, minimo, sedeId, children, className, alinear = 'centro' }: PropsCalendario & { children?: ReactNode; className?: string; alinear?: 'centro' | 'derecha' | 'izquierda' }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc); };
  }, [abierto]);
  const lado = { centro: 'left-1/2 -translate-x-1/2', derecha: 'right-0', izquierda: 'left-0' }[alinear];

  return (
    <div ref={caja} className="relative">
      <button type="button" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} aria-label="Elegir fecha en el calendario"
        className={className ?? 'rounded-lg border border-line bg-white p-1.5'}>
        {children ?? <CalendarDays className="size-4" />}
      </button>
      <AnimatePresence>
        {abierto && (
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className={cx('absolute top-full z-50 mt-2 rounded-[22px] shadow-[0_24px_60px_-12px_rgba(20,23,31,0.35)] ring-1 ring-black/5', lado, alinear === 'centro' ? 'origin-top' : alinear === 'derecha' ? 'origin-top-right' : 'origin-top-left')}>
            <Calendario valor={valor} minimo={minimo} sedeId={sedeId} alElegir={(d) => { alElegir(d); setAbierto(false); }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
