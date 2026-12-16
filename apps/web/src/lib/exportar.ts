/** Descarga una tabla como CSV que Excel abre bien (con tildes y separado por punto y coma). */
export function descargarCsv(nombre: string, filas: (string | number | null | undefined)[][]) {
  const csv = '﻿' + filas.map((f) => f.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre.endsWith('.csv') ? nombre : `${nombre}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Enlace de WhatsApp con el mensaje ya escrito (números peruanos de 9 dígitos llevan el 51). */
export function enlaceWhatsApp(telefono: string | null | undefined, texto: string) {
  const d = (telefono ?? '').replace(/\D/g, '');
  return d.length >= 9 ? `https://wa.me/${d.length === 9 ? `51${d}` : d}?text=${encodeURIComponent(texto)}` : null;
}

const TZ = 'America/Lima';
const fDia = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: 'numeric', month: 'short' });
const fDiaAnio = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const fCita = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/** "hoy", "ayer", "hace 5 días", "hace 3 meses", "hace 1 año". */
export function haceCuanto(iso: string) {
  const dias = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 30) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30.4);
  if (meses < 12) return `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;
  const anios = Math.floor(dias / 365);
  return `hace ${anios} ${anios === 1 ? 'año' : 'años'}`;
}
/** "8 dic." este año, "8 dic. 2025" otros años. */
export function fechaBreve(iso: string) {
  const mismoAnio = new Date(iso).getFullYear() === new Date().getFullYear();
  return (mismoAnio ? fDia : fDiaAnio).format(new Date(iso));
}
/** "sáb, 12 dic., 10:00" */
export const fechaCita = (iso: string) => fCita.format(new Date(iso));
/** Día de Lima (AAAA-MM-DD) de un instante. */
export const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
