import { aMinutos, type Turno } from './horario';
import type { Bloqueo, Doctor, Sede } from './tipos';

const TZ = 'America/Lima';
const diaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const minutosLima = (iso: string) => {
  const l = new Date(Date.parse(iso) - 5 * 3600_000);
  return l.getUTCHours() * 60 + l.getUTCMinutes();
};
/** 0 = domingo, del día AAAA-MM-DD. */
export const diaSemana = (dia: string) => new Date(`${dia}T12:00:00-05:00`).getUTCDay();

/** El horario que manda para un doctor: el suyo, o si no tiene, el de la clínica. */
export const turnosDe = (doctor: Doctor | undefined, clinica: Sede | undefined): Turno[] =>
  doctor?.turnos?.length ? doctor.turnos : clinica?.turnos ?? [];

/** Tramos [desde, hasta] (minutos del día) en que atiende ese día. Sin horario configurado = todo el día. */
export function tramosQueAtiende(turnos: Turno[], dia: string): [number, number][] | null {
  if (!turnos.length) return null;
  return turnos.filter((t) => t.dia === diaSemana(dia)).map((t) => [aMinutos(t.desde), aMinutos(t.hasta)] as [number, number]).sort((a, b) => a[0] - b[0]);
}

/** Tramos en que NO atiende, dentro de [inicio, fin] del dibujo, para sombrearlos. */
export function tramosSinAtencion(turnos: Turno[], dia: string, inicio: number, fin: number): [number, number][] {
  const si = tramosQueAtiende(turnos, dia);
  if (!si) return [];
  const no: [number, number][] = [];
  let cursor = inicio;
  for (const [a, b] of si) {
    if (a > cursor) no.push([cursor, Math.min(a, fin)]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < fin) no.push([cursor, fin]);
  return no.filter(([a, b]) => b > a);
}

/** ¿La cita [a, b) cae fuera de los turnos de ese día? */
export function fueraDeTurno(turnos: Turno[], dia: string, a: number, b: number) {
  const si = tramosQueAtiende(turnos, dia);
  if (!si) return false;
  return !si.some(([x, y]) => a >= x && b <= y);
}

/** Bloqueos que tocan ese día para ese doctor (los de toda la clínica también), en minutos del día. */
export function bloqueosDelDia(lista: Bloqueo[] | undefined, doctorId: number, dia: string) {
  return (lista ?? []).filter((b) => (b.doctorId === null || b.doctorId === doctorId) && diaDe(b.inicio) <= dia && diaDe(new Date(Date.parse(b.fin) - 1).toISOString()) >= dia)
    .map((b) => ({
      ...b,
      a: diaDe(b.inicio) < dia ? 0 : minutosLima(b.inicio),
      b: diaDe(new Date(Date.parse(b.fin) - 1).toISOString()) > dia ? 24 * 60 : minutosLima(b.fin) || 24 * 60,
    }));
}

/** Horas que conviene dibujar: el horario de la clínica (más lo que haga falta para que se vean todas las citas). */
export function rangoDeHoras(clinica: Sede | undefined, extremos: number[] = []): [number, number] {
  const t = clinica?.turnos ?? [];
  let ini = t.length ? Math.min(...t.map((x) => aMinutos(x.desde))) : 8 * 60;
  let fin = t.length ? Math.max(...t.map((x) => aMinutos(x.hasta))) : 19 * 60;
  for (const m of extremos) { ini = Math.min(ini, m); fin = Math.max(fin, m); }
  return [Math.floor(ini / 60), Math.ceil(fin / 60)];
}
