import { z } from 'zod';
import type { Turno } from '../db/schema';

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const turnoDto = z.object({
  dia: z.number().int().min(0).max(6),
  desde: z.string().regex(HORA, 'Hora inválida'),
  hasta: z.string().regex(HORA, 'Hora inválida'),
}).refine((t) => t.desde < t.hasta, { message: 'La hora de salida debe ser después de la de entrada' });
export const turnosDto = z.array(turnoDto).max(21);

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const DIAS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];

/** Día de la semana (0 = domingo) y minuto del día de un instante, en hora de Lima. */
export function enLima(fecha: Date) {
  const l = new Date(fecha.getTime() - 5 * 3600_000);
  return { dia: l.getUTCDay(), minuto: l.getUTCHours() * 60 + l.getUTCMinutes(), fecha: l.toISOString().slice(0, 10) };
}

/**
 * Si la cita [inicio, fin) cae dentro del horario. Sin turnos = sin restricción.
 * Devuelve null si está bien, o el motivo para mostrarlo.
 */
export function fueraDeHorario(turnos: Turno[], inicio: Date, fin: Date, quien: string): string | null {
  if (!turnos.length) return null;
  const a = enLima(inicio), b = enLima(new Date(fin.getTime() - 1));
  const delDia = turnos.filter((t) => t.dia === a.dia).sort((x, y) => x.desde.localeCompare(y.desde));
  if (!delDia.length) return `${quien} no atiende los ${DIAS[a.dia]}.`;
  const cabe = a.fecha === b.fecha && delDia.some((t) => a.minuto >= minutos(t.desde) && b.minuto < minutos(t.hasta));
  if (cabe) return null;
  return `Fuera del horario de ${quien}: los ${DIAS[a.dia]} atiende ${delDia.map((t) => `${t.desde}–${t.hasta}`).join(' y ')}.`;
}
