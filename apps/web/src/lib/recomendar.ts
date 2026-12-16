import type { GrupoPiezas, Hallazgo, Regla } from './tipos';

type Cara = 'v' | 'l' | 'm' | 'd' | 'o';

/**
 * Motor de recomendación: dado lo que hay en una pieza del odontograma, elige del catálogo
 * el procedimiento cuya regla calce mejor. Si varias calzan, gana la más específica
 * (un grupo de piezas concreto pesa más que "todas"; un rango de caras, también).
 * Copia de apps/api/src/catalogo/recomendar.ts: si cambias una, cambia la otra.
 */
export interface ProcRecomendable { id: number; nombre: string; reglas: Regla[]; activo: boolean }
export interface DatosPieza { pieza: number; caras: Partial<Record<Cara, string>>; estado: string | null }

export function enGrupo(pieza: number, grupo: GrupoPiezas): boolean {
  const cuadrante = Math.floor(pieza / 10), pos = pieza % 10;
  const temporal = cuadrante >= 5;
  switch (grupo) {
    case 'todas': return true;
    case 'temporales': return temporal;
    case 'anteriores': return !temporal && pos <= 3;
    case 'premolares': return !temporal && (pos === 4 || pos === 5);
    case 'molares': return !temporal && pos >= 6;
    case 'terceras_molares': return !temporal && pos === 8;
  }
}

/** Hallazgos presentes en una pieza, con las caras con caries si las hay. */
export function hallazgosDe(d: DatosPieza): { hallazgo: Hallazgo; caras: Cara[] }[] {
  const lista: { hallazgo: Hallazgo; caras: Cara[] }[] = [];
  const caries = (Object.keys(d.caras ?? {}) as Cara[]).filter((c) => d.caras[c] === 'caries');
  if (caries.length) lista.push({ hallazgo: 'caries', caras: caries });
  if (d.estado === 'extraccion') lista.push({ hallazgo: 'extraccion', caras: [] });
  if (d.estado === 'ausente') lista.push({ hallazgo: 'ausente', caras: [] });
  if (d.estado === 'endodoncia') lista.push({ hallazgo: 'endodoncia', caras: [] });
  return lista;
}

export function calza(r: Regla, hallazgo: Hallazgo, pieza: number | null, nCaras: number): boolean {
  if (r.hallazgo !== hallazgo) return false;
  if (pieza !== null && !enGrupo(pieza, r.piezas)) return false;
  if (hallazgo === 'caries') {
    if (r.carasMin && nCaras < r.carasMin) return false;
    if (r.carasMax && nCaras > r.carasMax) return false;
  }
  return true;
}
const peso = (r: Regla) => (r.piezas !== 'todas' ? 2 : 0) + (r.carasMin || r.carasMax ? 1 : 0);

/** El mejor procedimiento para un hallazgo, o null si ninguna regla lo cubre. */
export function mejorPara<T extends ProcRecomendable>(catalogo: T[], hallazgo: Hallazgo, pieza: number | null, nCaras = 0): T | null {
  let mejor: { p: T; peso: number } | null = null;
  for (const p of catalogo) {
    if (!p.activo) continue;
    for (const r of p.reglas ?? []) {
      if (!calza(r, hallazgo, pieza, nCaras)) continue;
      const w = peso(r);
      if (!mejor || w > mejor.peso || (w === mejor.peso && p.id < mejor.p.id)) mejor = { p, peso: w };
    }
  }
  return mejor?.p ?? null;
}
