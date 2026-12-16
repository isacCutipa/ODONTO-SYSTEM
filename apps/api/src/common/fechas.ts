// Perú no usa horario de verano: la zona horaria es siempre UTC-5.
const ZONA = '-05:00';

/** Fecha de hoy en Lima, en formato AAAA-MM-DD. */
export function hoyLima(): string {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
}

/** Inicio y fin (exclusivo) de un día de Lima. */
export function rangoDia(fecha: string): { desde: Date; hasta: Date } {
  const desde = new Date(`${fecha}T00:00:00${ZONA}`);
  return { desde, hasta: new Date(desde.getTime() + 24 * 3600_000) };
}

export function rangoMes(fecha: string): { desde: Date; hasta: Date } {
  const [a, m] = fecha.split('-').map(Number);
  const sig = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return {
    desde: new Date(`${a}-${String(m).padStart(2, '0')}-01T00:00:00${ZONA}`),
    hasta: new Date(`${sig}-01T00:00:00${ZONA}`),
  };
}

export const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
