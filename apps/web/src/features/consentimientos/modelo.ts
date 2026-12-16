import type { ConsentimientoResumen, PlantillaConsentimiento, RiesgoConsentimiento } from '../../lib/tipos';

export const RIESGO: Record<RiesgoConsentimiento, { texto: string; clase: string; punto: string }> = {
  bajo: { texto: 'Riesgo bajo', clase: 'bg-ok-soft text-ok', punto: 'bg-ok' },
  medio: { texto: 'Riesgo medio', clase: 'bg-warn-soft text-warn', punto: 'bg-warn' },
  alto: { texto: 'Riesgo alto', clase: 'bg-danger-soft text-danger', punto: 'bg-danger' },
};

/** Firmado (en pantalla o en papel) y no revocado. */
export const vigente = (c: Pick<ConsentimientoResumen, 'firmadoEn' | 'revocadoEn'>) => !!c.firmadoEn && !c.revocadoEn;

export type EstadoConsentimiento = 'firmado' | 'pendiente' | 'revocado';
export const estadoDe = (c: Pick<ConsentimientoResumen, 'firmadoEn' | 'revocadoEn'>): EstadoConsentimiento =>
  c.revocadoEn ? 'revocado' : c.firmadoEn ? 'firmado' : 'pendiente';

export interface ItemConProcedimiento { procedimientoId: number | null; descripcion: string; pieza: string | null }
export interface Faltante {
  plantilla: PlantillaConsentimiento;
  /** Los tratamientos que lo piden (vacío para el general). */
  motivos: ItemConProcedimiento[];
  /** Si ya se preparó pero falta firmar. */
  pendiente: ConsentimientoResumen | null;
}

/**
 * Qué consentimientos faltan: el general si nunca se firmó, y los específicos de los tratamientos indicados
 * que no tengan uno vigente.
 */
export function faltantes(plantillas: PlantillaConsentimiento[], firmados: ConsentimientoResumen[], items: ItemConProcedimiento[]): Faltante[] {
  const activas = plantillas.filter((p) => p.activo);
  const tiene = (p: PlantillaConsentimiento) =>
    firmados.some((c) => vigente(c) && (c.plantillaId === p.id || (p.tipo === 'general' && c.tipo === 'general')));
  const pendienteDe = (p: PlantillaConsentimiento) =>
    firmados.find((c) => estadoDe(c) === 'pendiente' && c.plantillaId === p.id) ?? null;
  const lista: Faltante[] = [];
  const general = activas.find((p) => p.tipo === 'general');
  if (general && !tiene(general)) lista.push({ plantilla: general, motivos: [], pendiente: pendienteDe(general) });
  for (const p of activas.filter((x) => x.tipo === 'especifico')) {
    const motivos = items.filter((i) => i.procedimientoId && p.procedimientoIds.includes(i.procedimientoId));
    if (motivos.length && !tiene(p)) lista.push({ plantilla: p, motivos, pendiente: pendienteDe(p) });
  }
  return lista;
}

/** "exodoncia (extracción dental) de la pieza 48" */
export function procedimientoCon(p: PlantillaConsentimiento, motivos: ItemConProcedimiento[]) {
  const piezas = [...new Set(motivos.map((m) => m.pieza).filter(Boolean))];
  if (!piezas.length) return p.procedimiento;
  return `${p.procedimiento} de ${piezas.length > 1 ? 'las piezas' : 'la pieza'} ${piezas.join(', ')}`;
}

/** Reduce una foto del celular a un JPEG liviano (lado mayor ~1600 px) para guardarla. */
export function comprimirFoto(archivo: File, lado = 1600, calidad = 0.75): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolver(c.toDataURL('image/jpeg', calidad));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}
