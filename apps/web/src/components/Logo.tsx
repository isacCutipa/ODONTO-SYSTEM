import { motion } from 'motion/react';
import { cx } from '../lib/formato';
import { useMarca } from '../lib/marca';

export const TRAZO_DIENTE =
  'M12 5.5C10.8 4.5 9.2 3.7 7.7 4C5.4 4.4 4 6.4 4.2 8.8C4.4 11 5.1 12.4 5.5 14.4C5.9 16.3 6 18.6 6.9 20C7.4 20.8 8.4 20.7 8.8 19.8C9.4 18.3 9.4 16.5 10 15C10.3 14.2 11 13.7 12 13.7C13 13.7 13.7 14.2 14 15C14.6 16.5 14.6 18.3 15.2 19.8C15.6 20.7 16.6 20.8 17.1 20C18 18.6 18.1 16.3 18.5 14.4C18.9 12.4 19.6 11 19.8 8.8C20 6.4 18.6 4.4 16.3 4C14.8 3.7 13.2 4.5 12 5.5Z';

/** Isotipo: un diente que se dibuja solo al aparecer (si `animado`). */
export function Isotipo({ tamano = 38, invertido = false, animado = false }: { tamano?: number; invertido?: boolean; animado?: boolean }) {
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-[28%] ${invertido ? 'bg-white' : 'bg-brand'}`}
      style={{ width: tamano, height: tamano }}
    >
      <svg viewBox="0 0 24 24" width={tamano * 0.68} height={tamano * 0.68} fill="none" aria-hidden>
        <motion.path
          d={TRAZO_DIENTE}
          stroke={invertido ? 'var(--color-brand)' : '#fff'}
          strokeWidth={1.7}
          strokeLinejoin="round"
          initial={animado ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1.4, ease: 'easeInOut', delay: 0.2 }}
        />
      </svg>
    </span>
  );
}

/**
 * El símbolo de la clínica: su logo (Configuración → Marca) o, si no subió uno, el diente.
 * Un logo de un solo color se pinta con el color de la marca (o de blanco sobre fondos oscuros).
 */
export function Simbolo({ tamano = 38, invertido = false, animado = false, imprimible = false }: { tamano?: number; invertido?: boolean; animado?: boolean; imprimible?: boolean }) {
  const marca = useMarca();
  if (!marca.logo) return <Isotipo tamano={tamano} invertido={invertido} animado={animado} />;
  const caja = { height: tamano, width: tamano * 1.55 };
  const entrada = animado ? { initial: { opacity: 0, scale: 0.85 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.6, delay: 0.1 } } : {};
  // Al imprimir, los fondos de color pueden no salir: ahí va el logo como imagen
  if (marca.logoMonocromo && !imprimible) {
    const mascara = `url("${marca.logo}") center / contain no-repeat`;
    return (
      <motion.span {...entrada} aria-hidden className={`inline-block shrink-0 ${invertido ? 'bg-white' : 'bg-brand'}`}
        style={{ ...caja, WebkitMask: mascara, mask: mascara }} />
    );
  }
  return <motion.img {...entrada} src={marca.logo} alt="" className="shrink-0 object-contain" style={caja} />;
}

export function Logo({ invertido = false, animado = false, grande = false }: { invertido?: boolean; animado?: boolean; grande?: boolean }) {
  const marca = useMarca();
  const nombre = marca.nombre || 'Mi clínica';
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <Simbolo tamano={grande ? 48 : 38} invertido={invertido} animado={animado} />
      <span className="min-w-0 leading-none">
        <span className={cx('block truncate', marca.letra === 'cursiva' ? 'font-logo' : 'font-extrabold tracking-[-0.03em]',
          grande ? 'text-[30px]' : nombre.length > 16 ? 'text-[18px]' : 'text-[22px]', invertido ? 'text-white' : 'text-brand')}>
          {nombre}
        </span>
        {!grande && marca.lema && <span className={cx('mt-1 block truncate text-[9px] font-semibold uppercase tracking-[0.08em]', invertido ? 'text-white/75' : 'text-muted')}>{marca.lema}</span>}
      </span>
    </span>
  );
}
