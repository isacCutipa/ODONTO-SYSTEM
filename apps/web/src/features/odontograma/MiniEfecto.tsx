import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import type { EfectoProcedimiento } from '../../lib/tipos';
import { Diente } from './Diente';
import { AZUL, ROJO, type Pieza } from './modelo';

const p = (caras: Pieza['caras'] = {}, estado: Pieza['estado'] = null): Pieza => ({ pieza: 36, caras, estado, nota: null });
const nada = () => {};

/** Cómo queda la pieza antes y después de cada efecto (con el mismo dibujo del odontograma). */
const CASOS: Record<string, [Pieza, Pieza]> = {
  ninguno: [p(), p()],
  restauracion: [p({ o: 'caries', d: 'caries' }), p({ o: 'restauracion', d: 'restauracion' })],
  exodoncia: [p({}, 'extraccion'), p({}, 'ausente')],
  endodoncia: [p({ o: 'caries', m: 'caries', d: 'caries' }), p({}, 'endodoncia')],
  corona: [p({}, 'endodoncia'), p({}, 'corona')],
  implante: [p({}, 'ausente'), p({}, 'implante')],
};

function Pza({ dato, tamano }: { dato: Pieza; tamano: number }) {
  return <Diente dato={dato} herramienta="seleccionar" seleccionada={false} editable={false} tamano={tamano} alPulsar={nada} soloDibujo />;
}

/** Puente de tres piezas: en mal estado (rojo) → bueno (azul). */
function Puente({ color, tamano }: { color: string; tamano: number }) {
  const t = Math.round(tamano * 0.62);
  return (
    <span className="relative flex">
      {[35, 36, 37].map((n) => <Pza key={n} dato={{ ...p(), pieza: n, estado: n === 36 ? 'ausente' : null }} tamano={t} />)}
      <span className="absolute inset-x-1 top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ background: color }} />
    </span>
  );
}

export function MiniEfecto({ efecto, activo, tamano = 30 }: { efecto: EfectoProcedimiento | null; activo?: boolean; tamano?: number }) {
  const flecha = <ArrowRight className="size-3.5 shrink-0 text-subtle" />;
  if (efecto === 'protesis') {
    return <span className="flex items-center gap-1.5"><Puente color={ROJO} tamano={tamano} />{flecha}<Puente color={AZUL} tamano={tamano} /></span>;
  }
  const [antes, despues] = CASOS[efecto ?? 'ninguno'];
  return (
    <span className="flex items-center gap-1.5">
      <Pza dato={antes} tamano={tamano} />
      {flecha}
      {/* El "después" se vuelve a dibujar al elegirlo, para ver el cambio */}
      <motion.span key={String(activo)} initial={activo ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
        <Pza dato={despues} tamano={tamano} />
      </motion.span>
    </span>
  );
}
