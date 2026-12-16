/** Un tramo de atención de un día (0 = domingo). Un día puede tener dos: mañana y tarde. */
export interface Turno { dia: number; desde: string; hasta: string }

export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0];

export const aMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const corta = (h: string) => h.replace(/^0/, '');

/** "Lun a vie 9:00–13:00 y 15:30–19:30 · Sáb 9:00–13:00" (agrupa los días seguidos con el mismo horario). */
export function textoHorario(turnos: Turno[]) {
  const dias = ORDEN_SEMANA.map((d) => ({
    d, h: turnos.filter((t) => t.dia === d).sort((a, b) => a.desde.localeCompare(b.desde)).map((t) => `${corta(t.desde)}–${corta(t.hasta)}`).join(' y '),
  })).filter((x) => x.h);
  const grupos: { de: number; a: number; h: string }[] = [];
  for (const x of dias) {
    const u = grupos[grupos.length - 1];
    if (u && u.h === x.h && ORDEN_SEMANA.indexOf(x.d) === ORDEN_SEMANA.indexOf(u.a) + 1) u.a = x.d;
    else grupos.push({ de: x.d, a: x.d, h: x.h });
  }
  return grupos.map((g) => `${DIAS_CORTOS[g.de]}${g.de !== g.a ? ` a ${DIAS_CORTOS[g.a].toLowerCase()}` : ''} ${g.h}`).join(' · ');
}
