const TZ = 'America/Lima';

const fHora = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const fFechaLarga = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fFechaCorta = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const fSoles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

export const hora = (iso: string) => fHora.format(new Date(iso));
export const fechaCorta = (iso: string) => fFechaCorta.format(new Date(iso));
export const fechaLarga = (iso: string | Date) => {
  const t = fFechaLarga.format(new Date(iso));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const soles = (n: number) => fSoles.format(n);

/** Fecha AAAA-MM-DD en Lima, con un desplazamiento opcional en días. */
export function diaLima(desplazamiento = 0): string {
  return new Date(Date.now() - 5 * 3600_000 + desplazamiento * 86_400_000).toISOString().slice(0, 10);
}
/** Mediodía de un día de Lima: seguro para formatear sin saltos de fecha. */
export const mediodia = (dia: string) => `${dia}T12:00:00-05:00`;

export function edad(fechaNacimiento: string | null): string {
  if (!fechaNacimiento) return '—';
  const [a, m, d] = fechaNacimiento.split('-').map(Number);
  const [ha, hm, hd] = diaLima().split('-').map(Number);
  const anios = ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
  return `${anios} años`;
}

export const iniciales = (nombre: string) =>
  nombre.replace(/^(Dra?\.)\s*/i, '').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export const cx = (...clases: (string | false | null | undefined)[]) => clases.filter(Boolean).join(' ');

/** "DNI 45879632", "C.E. 001234567", "Pasaporte AB12345" o "Sin documento". */
export function documento(p: { dni?: string | null; tipoDocumento?: string | null }) {
  if (!p.dni) return 'Sin documento';
  const t = p.tipoDocumento ?? 'DNI';
  return `${t === 'CE' ? 'C.E.' : t === 'PASAPORTE' ? 'Pasaporte' : 'DNI'} ${p.dni}`;
}
