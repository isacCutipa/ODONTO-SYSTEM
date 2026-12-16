import { motion } from 'motion/react';
import { useState } from 'react';
import { Tarjeta } from '../../components/ui';
import { NOMBRE_METODO } from '../../lib/atenciones';
import { cx, mediodia, soles } from '../../lib/formato';
import type { MetodoPago, Movimiento } from '../../lib/tipos';

const TZ = 'America/Lima';
const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const fDia = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const fMes = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, month: 'short', year: '2-digit' });
const sumarDias = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

/** Colores de cada método: los de sus marcas cuando las hay. */
export const COLOR_METODO: Record<MetodoPago, string> = {
  yape: '#742284', plin: '#00b6c9', efectivo: '#15803d', tarjeta: '#4a6cd8', transferencia: '#f59e0b',
};

/** Ingresos por día (o por mes en rangos largos), por método de pago y por doctor. */
export function GraficosCaja({ lista, desde, hasta }: { lista: Movimiento[]; desde: string; hasta: string }) {
  const ingresos = lista.filter((m) => m.tipo === 'ingreso');
  if (!ingresos.length) return null;
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <IngresosEnElTiempo ingresos={ingresos} desde={desde} hasta={hasta} />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
        <PorMetodo ingresos={ingresos} />
        <PorDoctor ingresos={ingresos} />
      </div>
    </div>
  );
}

function IngresosEnElTiempo({ ingresos, desde, hasta }: { ingresos: Movimiento[]; desde: string; hasta: string }) {
  const [foco, setFoco] = useState<number | null>(null);
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
  const porMes = dias > 62;
  const llave = (iso: string) => (porMes ? diaDe(iso).slice(0, 7) : diaDe(iso));
  const columnas: string[] = [];
  if (porMes) { for (let m = desde.slice(0, 7); m <= hasta.slice(0, 7);) { columnas.push(m); const [a, mm] = m.split('-').map(Number); m = new Date(Date.UTC(a, mm, 1)).toISOString().slice(0, 7); } }
  else for (let i = 0; i < dias; i++) columnas.push(sumarDias(desde, i));
  const totales = new Map<string, { monto: number; n: number }>();
  for (const m of ingresos) { const k = llave(m.fecha); const t = totales.get(k) ?? { monto: 0, n: 0 }; t.monto += m.monto; t.n++; totales.set(k, t); }
  const valores = columnas.map((c) => totales.get(c) ?? { monto: 0, n: 0 });
  const max = Math.max(...valores.map((v) => v.monto), 1);
  const mejor = valores.reduce((b, v, i) => (v.monto > valores[b].monto ? i : b), 0);
  const conPago = valores.filter((v) => v.monto > 0).length;
  const promedio = conPago ? valores.reduce((s, v) => s + v.monto, 0) / conPago : 0;
  const cada = Math.ceil(columnas.length / 12);
  const etiqueta = (c: string) => (porMes ? fMes.format(new Date(mediodia(`${c}-15`))) : String(Number(c.slice(8))));
  const titulo = (c: string) => { const t = porMes ? fMes.format(new Date(mediodia(`${c}-15`))) : fDia.format(new Date(mediodia(c))); return t.charAt(0).toUpperCase() + t.slice(1); };
  const i = foco ?? mejor;

  return (
    <Tarjeta titulo={porMes ? 'Ingresos por mes' : 'Ingresos por día'} accion={
      <span className="text-xs text-muted">Promedio {soles(promedio)} por {porMes ? 'mes' : 'día con pagos'}</span>
    }>
      <div className="mb-3 flex items-baseline gap-2">
        <span className="text-[13px] font-semibold text-muted">{foco === null ? `Mejor ${porMes ? 'mes' : 'día'}: ` : ''}{titulo(columnas[i])}</span>
        <span className="text-lg font-extrabold text-brand">{soles(valores[i].monto)}</span>
        <span className="text-xs text-muted">{valores[i].n} pago{valores[i].n === 1 ? '' : 's'}</span>
      </div>
      <div className="relative h-44" onMouseLeave={() => setFoco(null)}>
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${(promedio / max) * 100}%` }} aria-hidden="true" />
        <div className="flex h-full items-end gap-[3px]">
          {valores.map((v, k) => (
            <button key={columnas[k]} type="button" onMouseEnter={() => setFoco(k)} onFocus={() => setFoco(k)}
              aria-label={`${titulo(columnas[k])}: ${soles(v.monto)}`} className="flex h-full min-w-0 flex-1 items-end">
              <motion.span initial={{ height: 0 }} animate={{ height: `${Math.max(v.monto > 0 ? 3 : 1, (v.monto / max) * 100)}%` }}
                transition={{ duration: 0.5, delay: Math.min(k, 40) * 0.012, ease: 'easeOut' }}
                className={cx('block w-full rounded-t-md transition-colors', v.monto === 0 ? 'bg-line' : k === i ? 'bg-brand' : k === mejor ? 'bg-brand/70' : 'bg-brand/35')} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex gap-[3px] text-center text-[10px] text-subtle">
        {columnas.map((c, k) => <span key={c} className="min-w-0 flex-1 truncate">{k % cada === 0 ? etiqueta(c) : ''}</span>)}
      </div>
    </Tarjeta>
  );
}

function PorMetodo({ ingresos }: { ingresos: Movimiento[] }) {
  const total = ingresos.reduce((s, m) => s + m.monto, 0);
  const grupos = (Object.keys(COLOR_METODO) as MetodoPago[])
    .map((k) => ({ k, monto: ingresos.filter((m) => m.metodo === k).reduce((s, m) => s + m.monto, 0) }))
    .filter((g) => g.monto > 0).sort((a, b) => b.monto - a.monto);
  const R = 42, C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <Tarjeta titulo="Por método de pago">
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 110 110" className="size-28 shrink-0 -rotate-90" role="img" aria-label={grupos.map((g) => `${NOMBRE_METODO[g.k]} ${Math.round((g.monto / total) * 100)}%`).join(', ')}>
          <circle cx="55" cy="55" r={R} fill="none" stroke="var(--color-line)" strokeWidth="14" />
          {grupos.map((g, k) => {
            const largo = (g.monto / total) * C;
            const el = (
              <motion.circle key={g.k} cx="55" cy="55" r={R} fill="none" stroke={COLOR_METODO[g.k]} strokeWidth="14"
                strokeDashoffset={-acumulado} initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${Math.max(0, largo - 1.5)} ${C}` }}
                transition={{ duration: 0.6, delay: k * 0.1 }} />
            );
            acumulado += largo;
            return el;
          })}
        </svg>
        <ul className="min-w-0 flex-1 space-y-1.5 text-[13px]">
          {grupos.map((g) => (
            <li key={g.k} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOR_METODO[g.k] }} />
              <span className="flex-1 truncate font-semibold">{NOMBRE_METODO[g.k]}</span>
              <span className="text-xs text-muted">{Math.round((g.monto / total) * 100)}%</span>
              <span className="w-24 text-right font-bold">{soles(g.monto)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Tarjeta>
  );
}

function PorDoctor({ ingresos }: { ingresos: Movimiento[] }) {
  const mapa = new Map<string, number>();
  for (const m of ingresos) { const k = m.doctor?.nombre ?? 'Sin doctor'; mapa.set(k, (mapa.get(k) ?? 0) + m.monto); }
  const filas = [...mapa].sort((a, b) => b[1] - a[1]);
  const max = Math.max(...filas.map((f) => f[1]), 1);
  return (
    <Tarjeta titulo="Por doctor">
      <ul className="space-y-3 text-[13px]">
        {filas.map(([nombre, monto], k) => (
          <li key={nombre}>
            <div className="mb-1 flex justify-between gap-2"><span className="truncate font-semibold">{nombre}</span><span className="font-bold">{soles(monto)}</span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-canvas">
              <motion.div className={cx('h-full rounded-full', nombre === 'Sin doctor' ? 'bg-subtle' : 'bg-brand')}
                initial={{ width: 0 }} animate={{ width: `${(monto / max) * 100}%` }} transition={{ duration: 0.6, delay: k * 0.08 }} />
            </div>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
