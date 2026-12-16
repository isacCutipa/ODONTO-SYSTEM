import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { cx } from '../../lib/formato';

/** Cifra grande de un reporte, con su comparación (sube / baja) y una pista de qué significa. */
export function Cifra({ etiqueta, valor, detalle, variacion, invertir, icono, color = '#4a6cd8' }: {
  etiqueta: string; valor: string; detalle?: ReactNode; variacion?: number | null;
  /** En gastos o faltas, subir es malo. */
  invertir?: boolean; icono?: ReactNode; color?: string;
}) {
  const bueno = variacion == null || variacion === 0 ? null : (variacion > 0) !== !!invertir;
  const Flecha = variacion == null || variacion === 0 ? Minus : variacion > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="relative min-w-0 overflow-hidden rounded-3xl vidrio px-4 py-4 md:px-5 md:py-5">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[13px] font-medium text-muted">{etiqueta}</p>
        {icono && <span className="grid size-8 shrink-0 place-items-center rounded-xl" style={{ background: `${color}14`, color }}>{icono}</span>}
      </div>
      <p className="mt-1 whitespace-nowrap text-[clamp(20px,5vw,28px)] font-bold leading-tight tracking-[-0.03em]">{valor}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {variacion !== undefined && (
          <span className={cx('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-bold',
            bueno === null ? 'bg-canvas text-muted' : bueno ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger')}>
            <Flecha className="size-3.5" />{variacion == null ? 'Sin datos antes' : `${variacion > 0 ? '+' : ''}${variacion}%`}
          </span>
        )}
        {detalle && <span className="text-muted">{detalle}</span>}
      </div>
    </div>
  );
}

export interface Barra { clave: string; etiqueta: string; titulo: string; valor: number; valor2?: number }

/** Barras verticales con detalle al pasar el mouse. Si hay `valor2` se dibuja una segunda barra más clara al lado. */
export function Barras({ datos, formato, color = '#4a6cd8', color2 = '#f47c5b', nombre, nombre2, alto = 'h-48', resaltarMayor = true }: {
  datos: Barra[]; formato: (n: number) => string; color?: string; color2?: string;
  nombre?: string; nombre2?: string; alto?: string; resaltarMayor?: boolean;
}) {
  const [foco, setFoco] = useState<number | null>(null);
  const max = Math.max(...datos.map((d) => Math.max(d.valor, d.valor2 ?? 0)), 1);
  const mayor = datos.reduce((b, d, i) => (d.valor > datos[b].valor ? i : b), 0);
  const i = foco ?? (resaltarMayor ? mayor : null);
  const cada = Math.ceil(datos.length / 12);
  const doble = datos.some((d) => d.valor2 !== undefined);
  return (
    <div>
      <div className="mb-3 flex min-h-7 flex-wrap items-baseline gap-x-3 gap-y-1">
        {i !== null && datos[i] && <>
          <span className="text-[13px] font-semibold text-muted">{foco === null ? 'Lo más alto: ' : ''}{datos[i].titulo}</span>
          <span className="text-lg font-extrabold" style={{ color }}>{formato(datos[i].valor)}</span>
          {doble && <span className="text-sm font-bold" style={{ color: color2 }}>{nombre2}: {formato(datos[i].valor2 ?? 0)}</span>}
        </>}
        {doble && (
          <span className="ml-auto flex gap-3 text-xs text-muted">
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: color }} />{nombre}</span>
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: color2 }} />{nombre2}</span>
          </span>
        )}
      </div>
      <div className={cx('flex items-end gap-[3px]', alto)} onMouseLeave={() => setFoco(null)}>
        {datos.map((d, k) => (
          <button key={d.clave} type="button" onMouseEnter={() => setFoco(k)} onFocus={() => setFoco(k)}
            aria-label={`${d.titulo}: ${formato(d.valor)}${doble ? `, ${nombre2} ${formato(d.valor2 ?? 0)}` : ''}`}
            className="flex h-full min-w-0 flex-1 items-end gap-[2px]">
            {[d.valor, ...(doble ? [d.valor2 ?? 0] : [])].map((v, j) => (
              <motion.span key={j} initial={{ height: 0 }} animate={{ height: `${Math.max(v > 0 ? 3 : 1, (v / max) * 100)}%` }}
                transition={{ duration: 0.5, delay: Math.min(k, 40) * 0.012, ease: 'easeOut' }}
                className="block min-w-0 flex-1 rounded-t-md transition-opacity"
                style={{ background: v === 0 ? 'var(--color-line)' : j === 0 ? color : color2, opacity: v === 0 ? 1 : k === i || i === null ? 1 : 0.45 }} />
            ))}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-center text-[10px] text-subtle">
        {datos.map((d, k) => <span key={d.clave} className="min-w-0 flex-1 truncate">{k % cada === 0 ? d.etiqueta : ''}</span>)}
      </div>
    </div>
  );
}

/** Lista con barras horizontales: rankings y comparaciones. */
export function BarrasH({ filas, formato, vacio = 'Sin datos en este periodo.' }: {
  filas: { clave: string; texto: ReactNode; valor: number; detalle?: ReactNode; color?: string }[];
  formato: (n: number) => string; vacio?: string;
}) {
  if (!filas.length) return <p className="py-6 text-center text-sm text-muted">{vacio}</p>;
  const max = Math.max(...filas.map((f) => f.valor), 1);
  return (
    <ul className="space-y-3 text-[13px]">
      {filas.map((f, k) => (
        <li key={f.clave}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate font-semibold">{f.texto}</span>
            <span className="shrink-0 text-right"><b>{formato(f.valor)}</b>{f.detalle && <span className="ml-1.5 text-xs text-muted">{f.detalle}</span>}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-canvas">
            <motion.div className="h-full rounded-full" style={{ background: f.color ?? 'var(--color-brand)' }}
              initial={{ width: 0 }} animate={{ width: `${(f.valor / max) * 100}%` }} transition={{ duration: 0.6, delay: Math.min(k, 15) * 0.05 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Dona con leyenda y porcentajes. */
export function Dona({ partes, formato, centro }: {
  partes: { clave: string; texto: string; valor: number; color: string }[];
  formato: (n: number) => string; centro?: { valor: string; texto: string };
}) {
  const visibles = partes.filter((p) => p.valor > 0);
  const total = visibles.reduce((s, p) => s + p.valor, 0);
  if (!total) return <p className="py-6 text-center text-sm text-muted">Sin datos en este periodo.</p>;
  const R = 42, C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative size-32 shrink-0">
        <svg viewBox="0 0 110 110" className="size-full -rotate-90" role="img" aria-label={visibles.map((p) => `${p.texto} ${Math.round((p.valor / total) * 100)}%`).join(', ')}>
          <circle cx="55" cy="55" r={R} fill="none" stroke="var(--color-line)" strokeWidth="14" />
          {visibles.map((p, k) => {
            const largo = (p.valor / total) * C;
            const el = (
              <motion.circle key={p.clave} cx="55" cy="55" r={R} fill="none" stroke={p.color} strokeWidth="14"
                strokeDashoffset={-acumulado} initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${Math.max(0, largo - 1.5)} ${C}` }}
                transition={{ duration: 0.6, delay: k * 0.1 }} />
            );
            acumulado += largo;
            return el;
          })}
        </svg>
        {centro && (
          <span className="absolute inset-0 grid place-content-center text-center leading-tight">
            <b className="text-lg">{centro.valor}</b><span className="text-[10px] text-muted">{centro.texto}</span>
          </span>
        )}
      </div>
      <ul className="min-w-44 flex-1 space-y-1.5 text-[13px]">
        {visibles.map((p) => (
          <li key={p.clave} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="flex-1 truncate font-semibold">{p.texto}</span>
            <span className="text-xs text-muted">{Math.round((p.valor / total) * 100)}%</span>
            <span className="min-w-16 text-right font-bold">{formato(p.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barra apilada de una sola línea (por ejemplo, estados de las citas). */
export function Apilada({ partes }: { partes: { clave: string; texto: string; valor: number; color: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (!total) return <p className="py-6 text-center text-sm text-muted">Sin datos en este periodo.</p>;
  return (
    <div>
      <div className="flex h-4 overflow-hidden rounded-full bg-line">
        {partes.filter((p) => p.valor > 0).map((p, k) => (
          <motion.div key={p.clave} title={`${p.texto}: ${p.valor}`} className={cx('h-full', k > 0 && 'border-l-2 border-white')} style={{ background: p.color }}
            initial={{ width: 0 }} animate={{ width: `${(p.valor / total) * 100}%` }} transition={{ duration: 0.6, delay: k * 0.06 }} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {partes.filter((p) => p.valor > 0).map((p) => (
          <li key={p.clave} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} />
            <span className="font-semibold">{p.texto}</span>
            <span className="text-muted">{p.valor} · {Math.round((p.valor / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
