import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import {
  AZUL, ROJO, carasDe, esAnterior, esMarcaCara, esSuperior, nombreCara,
  type Cara, type Herramienta, type Pieza,
} from './modelo';

const COLOR_MARCA = { caries: ROJO, restauracion: AZUL };
const BORDE = '#94A3B3';
const trazo = { duration: 0.35, ease: 'easeOut' as const };

interface Props {
  dato: Pieza;
  herramienta: Herramienta;
  seleccionada: boolean;
  editable: boolean;
  tamano?: number;
  /** Clic en una cara. La pieza decide con el modelo qué hacer según la herramienta. */
  alPulsar: (pieza: number, cara: Cara) => void;
  /** Sin número ni anillo: se usa para la vista grande del panel de detalle. */
  soloDibujo?: boolean;
  /** Forma parte de una prótesis fija: no se eleva al pasar el mouse (el puente se dibuja encima). */
  fijo?: boolean;
}

/**
 * Una pieza dental: cinco caras pulsables y, encima, el estado de la pieza
 * completa (extracción, corona, endodoncia…). Cada marca se anima al aparecer.
 */
export const Diente = memo(function Diente({ dato, herramienta, seleccionada, editable, tamano = 38, alPulsar, soloDibujo, fijo }: Props) {
  const n = dato.pieza;
  const zona = carasDe(n);
  const superior = esSuperior(n);
  const ausente = dato.estado === 'ausente';

  // Molde MINSA: premolares y molares tienen el recuadro central (cara oclusal);
  // incisivos y caninos se dividen solo en cuatro triángulos, sin recuadro al centro.
  const formas: { cara: Cara; d: string }[] = esAnterior(n)
    ? [
        { cara: zona.arriba, d: 'M0 0H40L20 20Z' },
        { cara: zona.derecha, d: 'M40 0V40L20 20Z' },
        { cara: zona.abajo, d: 'M0 40H40L20 20Z' },
        { cara: zona.izquierda, d: 'M0 0L20 20L0 40Z' },
      ]
    : [
        { cara: zona.arriba, d: 'M0 0H40L28 12H12Z' },
        { cara: zona.derecha, d: 'M40 0V40L28 28V12Z' },
        { cara: zona.abajo, d: 'M0 40H40L28 28H12Z' },
        { cara: zona.izquierda, d: 'M0 0L12 12V28L0 40Z' },
        { cara: zona.centro, d: 'M12 12H28V28H12Z' },
      ];
  const pintaCaras = editable && esMarcaCara(herramienta);
  const tinte = pintaCaras ? (herramienta === 'caries' ? '#FBD5D6' : '#D3E0FB') : '#EEF2F6';

  const dibujo = (
    <svg viewBox="-3 -3 46 46" width={tamano} height={tamano} className="block overflow-visible" role="group" aria-label={`Pieza ${n}`}>
      <defs>
        <clipPath id={`recorte-${n}-${tamano}`}><rect width="40" height="40" rx="7" /></clipPath>
      </defs>

      <motion.g clipPath={`url(#recorte-${n}-${tamano})`} animate={{ opacity: ausente ? 0.3 : 1 }}>
        {formas.map(({ cara, d }) => {
          const marca = dato.caras[cara];
          return (
            // El color se anima con CSS (ver .cara en index.css): empieza en el mismo cuadro del clic
            <path
              key={cara} d={d} stroke={BORDE} strokeWidth={1} vectorEffect="non-scaling-stroke"
              className={pintaCaras && !marca ? 'cara cara-pintable' : 'cara'}
              onClick={(e) => { e.stopPropagation(); alPulsar(n, cara); }}
              style={{
                fill: marca ? COLOR_MARCA[marca] : '#FFFFFF',
                cursor: editable || herramienta === 'seleccionar' ? 'pointer' : 'default',
                ['--tinte' as string]: tinte,
              }}
            >
              <title>{`${n} · cara ${nombreCara(cara, n).toLowerCase()}${marca ? ` · ${marca === 'caries' ? 'caries' : 'restauración'}` : ''}`}</title>
            </path>
          );
        })}
      </motion.g>
      <rect width="40" height="40" rx="7" fill="none" stroke={BORDE} strokeWidth={1.2} pointerEvents="none" />

      {/* Estado de la pieza completa */}
      <AnimatePresence>
        {(dato.estado === 'extraccion' || ausente) && (
          <motion.g key="x" pointerEvents="none" stroke={ausente ? AZUL : ROJO} strokeWidth={3.4} strokeLinecap="round" exit={{ opacity: 0 }}>
            <motion.path d="M5 5L35 35" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={trazo} />
            <motion.path d="M35 5L5 35" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ ...trazo, delay: 0.18 }} />
          </motion.g>
        )}
        {dato.estado === 'corona' && (
          <motion.circle key="corona" cx="20" cy="20" r="21" fill="none" stroke={AZUL} strokeWidth={2.8} pointerEvents="none"
            initial={{ pathLength: 0, rotate: -90 }} animate={{ pathLength: 1, rotate: -90 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: 'easeInOut' }} />
        )}
        {dato.estado === 'endodoncia' && (
          <motion.path key="endo" d={superior ? 'M20 43V-3' : 'M20 -3V43'} stroke={AZUL} strokeWidth={3.4} strokeLinecap="round" pointerEvents="none"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ opacity: 0 }} transition={trazo} />
        )}
        {dato.estado === 'implante' && (
          <motion.g key="implante" pointerEvents="none" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }} style={{ transformOrigin: '20px 20px', transformBox: 'view-box' }}>
            <rect x="6.5" y="6.5" width="27" height="27" rx="4" fill="none" stroke={AZUL} strokeWidth={2.6} strokeDasharray="5 3.4" />
            <text x="20" y="24" textAnchor="middle" fontSize="10" fontWeight="800" fill={AZUL}>IMP</text>
          </motion.g>
        )}
      </AnimatePresence>
    </svg>
  );

  if (soloDibujo) return dibujo;

  const numero = (
    <span className={`text-[11px] leading-none tabular-nums ${seleccionada ? 'font-extrabold text-brand' : 'font-semibold text-muted'}`}>{n}</span>
  );
  return (
    <motion.div
      variants={{ oculto: { opacity: 0, y: superior ? -14 : 14, scale: 0.7 }, visible: { opacity: 1, y: 0, scale: 1 } }}
      transition={{ type: 'spring', stiffness: 380, damping: 24 }}
      whileHover={fijo ? undefined : { y: superior ? -3 : 3 }} whileTap={{ scale: 0.93 }}
      className="relative flex flex-col items-center gap-1.5 rounded-xl px-[2px] py-1.5"
    >
      {/* El anillo de selección viaja de una pieza a otra */}
      {seleccionada && (
        <motion.span layoutId="pieza-seleccionada" className="absolute inset-0 rounded-xl bg-brand-soft ring-[1.5px] ring-brand"
          transition={{ type: 'spring', stiffness: 480, damping: 34 }} />
      )}
      <span className={`relative flex flex-col items-center gap-1.5 ${superior ? '' : 'flex-col-reverse'}`}>
        {numero}
        {/* data-dibujo: la fila lo usa para ubicar el puente de una prótesis */}
        <span data-dibujo={n} className="block">{dibujo}</span>
      </span>
    </motion.div>
  );
});
