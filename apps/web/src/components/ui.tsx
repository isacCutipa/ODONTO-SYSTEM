import { Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../lib/formato';
import type { EstadoCita } from '../lib/tipos';

// ── Botón ──
const ESTILO_BOTON = {
  primario: 'bg-ink text-white shadow-[0_8px_20px_-10px_rgba(20,23,31,0.7)] hover:bg-ink/85',
  secundario: 'bg-white/85 text-ink ring-1 ring-inset ring-line hover:bg-white',
  suave: 'bg-brand-soft text-brand hover:bg-brand/15',
  azul: 'bg-brand text-white shadow-[0_8px_20px_-10px_rgba(43,89,217,0.8)] hover:bg-brand-dark',
  whatsapp: 'bg-wa text-white hover:brightness-95',
};
interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: keyof typeof ESTILO_BOTON; cargando?: boolean; chico?: boolean;
}
export function Boton({ variante = 'primario', cargando, chico, className, children, disabled, ...resto }: BotonProps) {
  return (
    <button
      {...resto}
      disabled={disabled || cargando}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition disabled:opacity-60',
        chico ? 'px-3.5 py-1.5 text-xs' : 'px-5 py-2.5 text-sm',
        ESTILO_BOTON[variante], className,
      )}
    >
      {cargando && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

// ── Tarjeta ──
export function Tarjeta({ titulo, accion, children, className }: { titulo?: string; accion?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0 rounded-3xl vidrio p-4 md:p-6', className)}>
      {(titulo || accion) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {titulo && <h2 className="text-[17px] font-bold">{titulo}</h2>}
          {accion}
        </header>
      )}
      {children}
    </section>
  );
}

export function Indicador({ etiqueta, valor, detalle, tono = 'ok' }: { etiqueta: string; valor: string; detalle?: string; tono?: 'ok' | 'warn' | 'danger' | 'muted' }) {
  const color = { ok: 'text-ok', warn: 'text-warn', danger: 'text-danger', muted: 'text-muted' }[tono];
  return (
    <div className="min-w-0 rounded-3xl vidrio px-4 py-4 md:px-6 md:py-5">
      <p className="text-[13px] font-medium text-muted">{etiqueta}</p>
      <p className="mt-1.5 whitespace-nowrap text-[clamp(20px,5.6vw,30px)] font-bold leading-tight tracking-[-0.03em]">{valor}</p>
      {detalle && <p className={cx('mt-1 text-xs font-semibold', color)}>{detalle}</p>}
    </div>
  );
}

// ── Insignias ──
const TONOS = {
  ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info', brand: 'bg-brand-soft text-brand', neutro: 'bg-white/70 text-muted ring-1 ring-inset ring-line',
};
export function Insignia({ tono = 'neutro', children }: { tono?: keyof typeof TONOS; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold', TONOS[tono])}>
      {children}
    </span>
  );
}

export const ESTADO_CITA: Record<EstadoCita, { texto: string; tono: keyof typeof TONOS }> = {
  pendiente: { texto: 'Pendiente', tono: 'warn' },
  confirmada: { texto: 'Confirmada', tono: 'ok' },
  en_consulta: { texto: 'En consulta', tono: 'brand' },
  atendida: { texto: 'Atendida', tono: 'info' },
  cancelada: { texto: 'Cancelada', tono: 'danger' },
  reprogramar: { texto: 'Pide otra fecha', tono: 'danger' },
  no_asistio: { texto: 'No asistió', tono: 'neutro' },
};
export function InsigniaCita({ estado }: { estado: EstadoCita }) {
  const e = ESTADO_CITA[estado];
  return <Insignia tono={e.tono}><span className="size-1.5 rounded-full bg-current" />{e.texto}</Insignia>;
}

// ── Formularios ──
export const CLASE_CAMPO =
  'w-full rounded-xl border border-line bg-white/80 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-subtle focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10';

export function Campo({ etiqueta, error, className, ...resto }: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; error?: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <input {...resto} className={cx(CLASE_CAMPO, error && 'border-danger')} />
      {error && <span className="mt-1 block text-xs font-medium text-danger">{error}</span>}
    </label>
  );
}

// ── Estados de carga y error ──
/** Mientras carga: siluetas grises con brillo (en vez de un circulito girando). */
export function Cargando({ texto = 'Cargando…', filas = 3 }: { texto?: string; filas?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex w-full flex-col gap-3 py-6">
      <span className="sr-only">{texto}</span>
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.22 }}>
          <span className="silueta size-10 shrink-0 rounded-2xl" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="silueta h-3 rounded-full" style={{ width: `${68 - i * 12}%` }} />
            <span className="silueta h-2.5 w-1/3 rounded-full" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Silueta de una pantalla entera, mientras se descarga su código. */
export function Esqueleto() {
  return (
    <div role="status" className="flex flex-1 flex-col gap-5 px-4 pb-6 pt-6 md:px-7">
      <span className="sr-only">Abriendo…</span>
      <span className="silueta h-8 w-56 rounded-xl" />
      <span className="silueta h-4 w-40 rounded-full" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <span key={i} className="silueta h-28 rounded-3xl" />)}
      </div>
      <span className="silueta h-72 rounded-3xl" />
    </div>
  );
}

/** Un número que sube contando hasta su valor (S/ 250.00, 6 citas…). */
export function CifraAnimada({ valor, formato = (n) => String(Math.round(n)) }: { valor: number; formato?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previo = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const desde = previo.current;
    previo.current = valor;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || desde === valor) { el.textContent = formato(valor); return; }
    const t0 = performance.now(), dur = 700;
    let id = 0;
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / dur), suave = 1 - Math.pow(1 - p, 3);
      el.textContent = formato(desde + (valor - desde) * suave);
      if (p < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{formato(0)}</span>;
}
export function Aviso({ tono = 'danger', children }: { tono?: 'danger' | 'warn' | 'info'; children: ReactNode }) {
  const c = { danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn', info: 'bg-info-soft text-info' }[tono];
  return <div role="alert" className={cx('rounded-xl px-3.5 py-3 text-sm font-medium', c)}>{children}</div>;
}
export function Vacio({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted">{children}</p>;
}

export function Avatar({ nombre, color = '#F47C5B', tamano = 36 }: { nombre: string; color?: string; tamano?: number }) {
  const letras = nombre.replace(/^(Dra?\.)\s*/i, '').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full font-bold text-white"
      style={{ width: tamano, height: tamano, background: color, fontSize: tamano * 0.34 }}
    >
      {letras}
    </span>
  );
}

/**
 * Los modales se dibujan directo en <body>: así ninguna tarjeta de vidrio (que usa desenfoque)
 * los encierra dentro de su recuadro.
 */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
