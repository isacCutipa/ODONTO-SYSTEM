import { Check, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { CLASE_CAMPO } from '../../components/ui';
import { cx } from '../../lib/formato';

export const COLORES = ['#2B59D9', '#F47C5B', '#0E9F6E', '#8B5CF6', '#D99A00', '#E11D74', '#0EA5B7', '#14171F'];
export const NOMBRE_ROL = { admin: 'Administración', doctor: 'Doctor', recepcion: 'Recepción' } as const;

/** Color con el que la persona aparece en la agenda y en su avatar. */
export function ElegirColor({ valor, onChange }: { valor: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {COLORES.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={`Color ${c}`} aria-pressed={valor.toLowerCase() === c.toLowerCase()}
          className="grid size-8 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-white transition hover:scale-110"
          style={{ background: c, ['--tw-ring-color' as string]: valor.toLowerCase() === c.toLowerCase() ? c : 'transparent' }}>
          {valor.toLowerCase() === c.toLowerCase() && <Check className="size-4 text-white" strokeWidth={3} />}
        </button>
      ))}
    </div>
  );
}

/** 0 a 4 según largo, números, mayúsculas y símbolos. */
export function fuerza(clave: string) {
  if (!clave) return 0;
  let n = clave.length >= 8 ? 1 : 0;
  if (clave.length >= 12) n++;
  if (/\d/.test(clave) && /[a-záéíóúñ]/i.test(clave)) n++;
  if (/[A-Z]/.test(clave) && /[^A-Za-z0-9]/.test(clave)) n++;
  return Math.min(4, n);
}
const TEXTO_FUERZA = ['Muy corta', 'Débil', 'Aceptable', 'Buena', 'Muy buena'];
const COLOR_FUERZA = ['bg-danger', 'bg-danger', 'bg-warn', 'bg-ok', 'bg-ok'];

export function CampoClave({ etiqueta, valor, onChange, medidor, autoComplete }: {
  etiqueta: string; valor: string; onChange: (v: string) => void; medidor?: boolean; autoComplete?: string;
}) {
  const [ver, setVer] = useState(false);
  const f = fuerza(valor);
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <span className="relative block">
        <input type={ver ? 'text' : 'password'} value={valor} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete}
          className={cx(CLASE_CAMPO, 'pr-11')} />
        <button type="button" onClick={() => setVer(!ver)} aria-label={ver ? 'Ocultar' : 'Mostrar'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle hover:text-ink">
          {ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </span>
      {medidor && valor && (
        <span className="mt-2 flex items-center gap-2">
          <span className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full transition', i <= f ? COLOR_FUERZA[f] : 'bg-line')} />)}
          </span>
          <span className="w-20 text-right text-[11px] font-semibold text-muted">{TEXTO_FUERZA[f]}</span>
        </span>
      )}
    </label>
  );
}
