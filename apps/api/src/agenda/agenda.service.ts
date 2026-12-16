import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { and, eq, gt, gte, lt, ne, notInArray, sql } from 'drizzle-orm';
import { rangoDia, rangoMes } from '../common/fechas';
import { AtencionesService } from '../atenciones/atenciones.service';
import { PlanService } from '../plan/plan.service';
import { DB, Db } from '../db/db.module';
import { bloqueos, citas, pacientes, sedes, usuarios, type MovimientoCita } from '../db/schema';
import { fueraDeHorario } from '../common/turnos';

export type EstadoCita = 'pendiente' | 'confirmada' | 'en_consulta' | 'atendida' | 'cancelada' | 'reprogramar' | 'no_asistio';
/** Estados que la clínica puede poner a mano (en consulta y atendida los pone la atención). */
export type EstadoManual = 'pendiente' | 'confirmada' | 'cancelada' | 'reprogramar' | 'no_asistio';
/** Una cita así no ocupa el horario. */
export const LIBERAN: EstadoCita[] = ['cancelada', 'no_asistio'];
/** El paciente puede pedir cambio o cancelar hasta estas horas antes; luego, solo la clínica. */
export const HORAS_LIMITE_PACIENTE = 24;
export type RespuestaPaciente = { respuesta: 'confirmar' | 'reprogramar' | 'cancelar'; nota?: string };
export interface CitaDto { pacienteId: number; doctorId: number; sedeId: number; inicio: string; duracionMin: number; motivo: string; tratamientoIds?: number[]; por?: string; forzar?: boolean }

const fmtFecha = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' });
const fmtHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true });

@Injectable()
export class AgendaService {
  constructor(@Inject(DB) private readonly db: Db, private readonly atenciones: AtencionesService, private readonly plan: PlanService) {}

  /** Citas de un día. sedeId vacío = todas las sedes. */
  async delDia(fecha: string, sedeId?: number) {
    const { desde, hasta } = rangoDia(fecha);
    return this.delRango(desde, hasta, sedeId);
  }

  /** Citas de una semana (7 días desde `fecha`), para la vista semanal. */
  semana(fecha: string, sedeId?: number) {
    const { desde } = rangoDia(fecha);
    return this.delRango(desde, new Date(desde.getTime() + 7 * 86_400_000), sedeId);
  }

  private async delRango(desde: Date, hasta: Date, sedeId?: number) {
    const filas = await this.db.query.citas.findMany({
      where: and(gte(citas.inicio, desde), lt(citas.inicio, hasta), sedeId ? eq(citas.sedeId, sedeId) : undefined),
      with: {
        paciente: {
          columns: { id: true, nombres: true, apellidos: true, dni: true, tipoDocumento: true, telefono: true },
          // ¿Ya tiene historia básica? Sin ella, al atender primero se llena
          extras: (t, { sql: q }) => ({
            historiaLista: q<boolean>`(${t.anamnesis}->>'basicaEn' is not null or ${t.anamnesis}->>'completadaEn' is not null)`.as('historia_lista'),
          }),
        },
        doctor: { columns: { id: true, nombre: true, color: true } },
        sede: { columns: { id: true, nombre: true, telefono: true, whatsapp: true } },
      },
      orderBy: citas.inicio,
    });
    const porCita = await this.atenciones.porCitas(filas.map((c) => c.id));
    return filas.map((c) => ({ ...c, atencion: porCita.get(c.id) ?? null }));
  }

  /** Cuántas citas activas hay cada día de un mes (para el calendario). mes = AAAA-MM. */
  async conteoMes(mes: string, sedeId?: number) {
    const { desde, hasta } = rangoMes(`${mes}-01`);
    const dia = sql<string>`to_char(${citas.inicio} at time zone 'America/Lima', 'YYYY-MM-DD')`;
    const filas = await this.db.select({ dia, total: sql<number>`count(*)::int` }).from(citas)
      .where(and(gte(citas.inicio, desde), lt(citas.inicio, hasta), notInArray(citas.estado, LIBERAN), sedeId ? eq(citas.sedeId, sedeId) : undefined))
      .groupBy(dia);
    return Object.fromEntries(filas.map((f) => [f.dia, Number(f.total)]));
  }

  async crear(dto: CitaDto) {
    const inicio = new Date(dto.inicio);
    const fin = new Date(inicio.getTime() + dto.duracionMin * 60_000);

    // Un doctor no puede tener dos citas que se crucen, ni citas en un horario bloqueado o fuera de su horario
    await this.sinCruce(dto.doctorId, inicio, fin);
    await this.dentroDeHorario(dto.doctorId, dto.sedeId, inicio, fin, dto.forzar);
    const ids = dto.tratamientoIds ?? [];
    await this.plan.validarParaCita(dto.pacienteId, ids);

    const [cita] = await this.db.insert(citas).values({
      pacienteId: dto.pacienteId, doctorId: dto.doctorId, sedeId: dto.sedeId,
      inicio, fin, motivo: dto.motivo, token: randomBytes(9).toString('base64url'),
      historial: [{ en: new Date().toISOString(), estado: 'pendiente', por: dto.por ?? 'Clínica', nota: 'Cita creada' }],
    }).returning();
    // La cita ya sabe qué procedimientos del plan toca
    await this.plan.vincularCita(cita.id, ids);
    return cita;
  }

  /** Un doctor no puede tener dos citas que se crucen (las canceladas y las que no asistió no cuentan). */
  private async sinCruce(doctorId: number, inicio: Date, fin: Date, excepto?: number) {
    const [cruce] = await this.db.select({ id: citas.id }).from(citas).where(and(
      eq(citas.doctorId, doctorId), notInArray(citas.estado, LIBERAN),
      lt(citas.inicio, fin), gt(citas.fin, inicio), excepto ? ne(citas.id, excepto) : undefined,
    ));
    if (cruce) throw new ConflictException('El doctor ya tiene una cita en ese horario');
  }

  /**
   * Bloqueos (almuerzo, vacaciones…) no se pueden saltar. El horario del doctor (o el de la clínica) sí,
   * pero solo si quien agenda lo confirma: llega `forzar` después del aviso.
   */
  private async dentroDeHorario(doctorId: number, sedeId: number, inicio: Date, fin: Date, forzar?: boolean) {
    const [b] = await this.db.select({ motivo: bloqueos.motivo, inicio: bloqueos.inicio, fin: bloqueos.fin, doctorId: bloqueos.doctorId })
      .from(bloqueos).where(and(
        eq(bloqueos.sedeId, sedeId), lt(bloqueos.inicio, fin), gt(bloqueos.fin, inicio),
        sql`(${bloqueos.doctorId} is null or ${bloqueos.doctorId} = ${doctorId})`,
      )).limit(1);
    if (b) throw new ConflictException(`Ese horario está bloqueado${b.doctorId ? '' : ' para toda la clínica'}: ${b.motivo || 'sin motivo'} (${periodo(b.inicio, b.fin)}).`);
    if (forzar) return;
    const [[doc], [sede]] = await Promise.all([
      this.db.select({ nombre: usuarios.nombre, turnos: usuarios.turnos }).from(usuarios).where(eq(usuarios.id, doctorId)),
      this.db.select({ turnos: sedes.turnos }).from(sedes).where(eq(sedes.id, sedeId)),
    ]);
    const propio = doc?.turnos?.length ? doc.turnos : null;
    const motivo = fueraDeHorario(propio ?? sede?.turnos ?? [], inicio, fin, propio ? doc!.nombre : 'la clínica');
    if (motivo) throw new ConflictException({ message: `${motivo} ¿Agendar igual?`, codigo: 'fuera_de_horario' });
  }

  // ── Bloqueos de horario ──
  listarBloqueos(desde: string, hasta: string, sedeId: number) {
    return this.db.query.bloqueos.findMany({
      where: and(eq(bloqueos.sedeId, sedeId), lt(bloqueos.inicio, rangoDia(hasta).hasta), gt(bloqueos.fin, rangoDia(desde).desde)),
      orderBy: bloqueos.inicio,
    });
  }

  async bloquear(dto: { doctorId: number | null; inicio: string; fin: string; motivo: string }, sedeId: number, por: number) {
    const inicio = new Date(dto.inicio), fin = new Date(dto.fin);
    if (fin <= inicio) throw new BadRequestException('El final debe ser después del inicio');
    if (fin.getTime() - inicio.getTime() > 92 * 86_400_000) throw new BadRequestException('Un bloqueo puede durar hasta 3 meses');
    // Avisa si hay citas que quedarían dentro del bloqueo (no se borran: hay que moverlas)
    const choque = await this.db.select({ inicio: citas.inicio, nombres: pacientes.nombres, apellidos: pacientes.apellidos })
      .from(citas).innerJoin(pacientes, eq(pacientes.id, citas.pacienteId)).where(and(
        eq(citas.sedeId, sedeId), notInArray(citas.estado, [...LIBERAN, 'atendida']), lt(citas.inicio, fin), gt(citas.fin, inicio),
        dto.doctorId ? eq(citas.doctorId, dto.doctorId) : undefined,
      )).orderBy(citas.inicio);
    const [b] = await this.db.insert(bloqueos).values({ sedeId, doctorId: dto.doctorId, inicio, fin, motivo: dto.motivo.trim(), creadoPor: por }).returning();
    const h = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    return { bloqueo: b, citasAfectadas: choque.map((c) => `${h.format(c.inicio)} · ${c.nombres.split(' ')[0]} ${c.apellidos.split(' ')[0]}`) };
  }

  async quitarBloqueo(id: number, sedeId: number) {
    const [b] = await this.db.delete(bloqueos).where(and(eq(bloqueos.id, id), eq(bloqueos.sedeId, sedeId))).returning();
    if (!b) throw new NotFoundException('Bloqueo no encontrado');
  }

  private async cita(id: number) {
    const c = await this.db.query.citas.findFirst({ where: eq(citas.id, id) });
    if (!c) throw new NotFoundException('Cita no encontrada');
    return c;
  }

  /**
   * Cambio de estado hecho por la clínica (recepción, doctores, admin). Es flexible, pero deja rastro:
   * cancelar pide motivo, "no asistió" solo cuando ya pasó la hora, y restaurar recupera lo que estaba agendado.
   */
  async cambiarEstado(id: number, estado: EstadoManual, por: string, nota?: string) {
    const c = await this.cita(id);
    if (c.estado === estado) return c;
    if (c.estado === 'en_consulta' || c.estado === 'atendida') {
      throw new ConflictException('Esta cita ya tiene una atención: se maneja desde la atención');
    }
    if (estado === 'cancelada' && !nota?.trim()) throw new BadRequestException('Indica el motivo de la cancelación');
    if (estado === 'no_asistio' && c.inicio > new Date()) throw new BadRequestException('Solo se marca "no asistió" cuando ya pasó la hora de la cita');

    const mov: MovimientoCita = { en: new Date().toISOString(), estado, por, ...(nota?.trim() ? { nota: nota.trim() } : {}) };
    const sale = LIBERAN.includes(estado);
    const vuelve = LIBERAN.includes(c.estado) && !sale;
    if (sale) mov.tratamientoIds = await this.plan.liberarCita(id);
    if (vuelve) await this.sinCruce(c.doctorId, c.inicio, c.fin, id); // si alguien tomó ese horario, hay que reprogramar

    const [cita] = await this.db.update(citas).set({
      estado, historial: [...c.historial, mov],
      // Lo que pidió el paciente queda atendido cuando la clínica decide
      ...(estado !== 'reprogramar' ? { solicitud: null } : {}),
    }).where(eq(citas.id, id)).returning();
    if (vuelve) await this.plan.reVincularCita(id, ultimosAgendados(c.historial));
    return cita;
  }

  /** Mover la cita a otro día, hora o doctor. Vuelve a "pendiente" para que el paciente la confirme. */
  /**
   * Suma procedimientos del plan a una cita ya agendada y, si hace falta, la alarga.
   * Si al alargarla choca con otra cita del doctor, avisa con quién y a qué hora.
   */
  async ampliar(id: number, dto: { tratamientoIds: number[]; duracionMin: number }, por: string) {
    const c = await this.cita(id);
    if (LIBERAN.includes(c.estado)) throw new ConflictException('Esta cita está cancelada: agenda una nueva');
    if (c.estado === 'en_consulta' || c.estado === 'atendida') throw new ConflictException('Esta cita ya se atendió');
    await this.plan.validarParaCita(c.pacienteId, dto.tratamientoIds);
    const actual = Math.round((c.fin.getTime() - c.inicio.getTime()) / 60_000);
    const minutos = Math.max(actual, dto.duracionMin);
    const fin = new Date(c.inicio.getTime() + minutos * 60_000);
    if (minutos > actual) {
      const [cruce] = await this.db.select({ inicio: citas.inicio, nombres: pacientes.nombres, apellidos: pacientes.apellidos })
        .from(citas).innerJoin(pacientes, eq(pacientes.id, citas.pacienteId)).where(and(
          eq(citas.doctorId, c.doctorId), notInArray(citas.estado, LIBERAN), ne(citas.id, id),
          lt(citas.inicio, fin), gt(citas.fin, c.inicio),
        ));
      if (cruce) {
        const h = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).format(cruce.inicio);
        throw new ConflictException(`No cabe: a las ${h} el doctor atiende a ${cruce.nombres.split(' ')[0]} ${cruce.apellidos.split(' ')[0]}. Agéndalo aparte o pásalo a otra sesión.`);
      }
    }
    const [cita] = await this.db.update(citas).set({
      fin,
      historial: [...c.historial, { en: new Date().toISOString(), estado: c.estado, por, nota: minutos > actual ? `Se alargó de ${actual} a ${minutos} min` : 'Se sumaron procedimientos' }],
    }).where(eq(citas.id, id)).returning();
    await this.plan.vincularCita(id, dto.tratamientoIds);
    return cita;
  }

  async reprogramar(id: number, dto: { inicio: string; duracionMin: number; doctorId: number; forzar?: boolean }, por: string) {
    const c = await this.cita(id);
    if (c.estado === 'en_consulta' || c.estado === 'atendida') throw new ConflictException('Esta cita ya fue atendida');
    const inicio = new Date(dto.inicio);
    const fin = new Date(inicio.getTime() + dto.duracionMin * 60_000);
    if (inicio < new Date(Date.now() - 5 * 60_000)) throw new BadRequestException('Elige una fecha futura');
    await this.sinCruce(dto.doctorId, inicio, fin, id);
    await this.dentroDeHorario(dto.doctorId, c.sedeId, inicio, fin, dto.forzar);
    const [cita] = await this.db.update(citas).set({
      inicio, fin, doctorId: dto.doctorId, estado: 'pendiente', solicitud: null, recordatorioEnviadoEn: null,
      historial: [...c.historial, { en: new Date().toISOString(), estado: 'pendiente', por, nota: 'Reprogramada', de: c.inicio.toISOString() }],
    }).where(eq(citas.id, id)).returning();
    if (LIBERAN.includes(c.estado)) await this.plan.reVincularCita(id, ultimosAgendados(c.historial));
    return cita;
  }

  // ── Recordatorios por WhatsApp (envío asistido con enlace wa.me) ──
  async recordatorios(fecha: string, sedeId?: number) {
    const filas = await this.delDia(fecha, sedeId);
    return filas
      .filter((c) => !LIBERAN.includes(c.estado))
      .map((c) => {
        const mensaje = this.mensaje(c);
        return {
          id: c.id, inicio: c.inicio, estado: c.estado, motivo: c.motivo,
          recordatorioEnviadoEn: c.recordatorioEnviadoEn,
          paciente: c.paciente, doctor: c.doctor, sede: c.sede,
          mensaje,
          enlaceWhatsApp: enlaceWa(c.paciente.telefono, mensaje),
        };
      });
  }

  async marcarEnviado(id: number) {
    const [cita] = await this.db.update(citas).set({ recordatorioEnviadoEn: new Date() })
      .where(eq(citas.id, id)).returning({ id: citas.id, recordatorioEnviadoEn: citas.recordatorioEnviadoEn });
    if (!cita) throw new NotFoundException('Cita no encontrada');
    return cita;
  }

  private mensaje(c: { inicio: Date; token: string; paciente: { nombres: string }; doctor: { nombre: string }; sede: { nombre: string; whatsapp?: string | null; telefono?: string | null } }) {
    const web = process.env.WEB_URL ?? 'http://localhost:5173';
    const contacto = c.sede.whatsapp || c.sede.telefono;
    return [
      `Hola ${c.paciente.nombres.split(' ')[0]}, te recordamos tu cita en ${c.sede.nombre} ` +
        `el ${fmtFecha.format(c.inicio)} a las ${fmtHora.format(c.inicio)} con ${c.doctor.nombre}.`,
      '',
      `Confirma o reprograma aquí: ${web}/c/${c.token}`,
      ...(contacto ? [`¿Dudas? Escríbenos o llámanos al ${contacto}.`] : []),
    ].join('\n');
  }

  // ── Página pública de confirmación (sin sesión, por token) ──
  async publica(token: string) {
    const c = await this.db.query.citas.findFirst({
      where: eq(citas.token, token),
      with: {
        paciente: { columns: { nombres: true } },
        doctor: { columns: { nombre: true } },
        sede: { columns: { nombre: true, direccion: true, telefono: true, whatsapp: true, horario: true } },
      },
    });
    if (!c) throw new NotFoundException('El enlace no es válido');
    const horasFaltan = (c.inicio.getTime() - Date.now()) / 3_600_000;
    const activa = ['pendiente', 'confirmada', 'reprogramar'].includes(c.estado) && horasFaltan > 0;
    // Solo lo mínimo: nada de datos clínicos ni apellidos en una página abierta
    return {
      paciente: c.paciente.nombres.split(' ')[0], doctor: c.doctor.nombre, sede: c.sede,
      inicio: c.inicio, fin: c.fin, estado: c.estado, solicitud: c.solicitud,
      puedeConfirmar: activa && c.estado !== 'confirmada',
      // Pedir cambio o cancelar: solo con anticipación; después, se coordina con la clínica
      puedeCambiar: activa && horasFaltan >= HORAS_LIMITE_PACIENTE,
      horasLimite: HORAS_LIMITE_PACIENTE,
    };
  }

  async responder(token: string, { respuesta, nota }: RespuestaPaciente) {
    const c = await this.db.query.citas.findFirst({ where: eq(citas.token, token) });
    if (!c) throw new NotFoundException('El enlace no es válido');
    const p = await this.publica(token);
    if (respuesta === 'confirmar' && !p.puedeConfirmar) {
      throw new ConflictException('Esta cita ya no se puede confirmar. Comunícate con la clínica');
    }
    if (respuesta !== 'confirmar' && !p.puedeCambiar) {
      throw new ConflictException(`Faltan menos de ${HORAS_LIMITE_PACIENTE} horas para tu cita: para cambiarla o cancelarla, escríbenos o llámanos`);
    }
    const estado: EstadoCita = respuesta === 'confirmar' ? 'confirmada' : respuesta === 'cancelar' ? 'cancelada' : 'reprogramar';
    const texto = nota?.trim() || null;
    const mov: MovimientoCita = { en: new Date().toISOString(), estado, por: 'Paciente', ...(texto ? { nota: texto } : {}) };
    if (estado === 'cancelada') mov.tratamientoIds = await this.plan.liberarCita(c.id);
    await this.db.update(citas).set({
      estado, historial: [...c.historial, mov],
      solicitud: estado === 'confirmada' ? null : texto ?? (estado === 'cancelada' ? 'Canceló desde su enlace' : 'Pidió otra fecha'),
    }).where(eq(citas.id, c.id));
    return this.publica(token);
  }
}

/** Los procedimientos que tenía la cita antes de su última cancelación. */
function ultimosAgendados(historial: MovimientoCita[]): number[] {
  return [...historial].reverse().find((m) => m.tratamientoIds)?.tratamientoIds ?? [];
}

function enlaceWa(telefono: string | null, mensaje: string): string | null {
  const digitos = (telefono ?? '').replace(/\D/g, '');
  if (digitos.length < 9) return null;
  const numero = digitos.length === 9 ? `51${digitos}` : digitos; // celulares de Perú: 51 + 9 dígitos
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

/** "del lun 15 dic. al mar 16 dic." si son días completos; si no, "lun 15 dic. 13:00 a 14:00". */
function periodo(inicio: Date, fin: Date) {
  const dia = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short' });
  const h = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
  const enteros = h.format(inicio) === '00:00' && h.format(fin) === '00:00';
  if (enteros) {
    const ultimo = new Date(fin.getTime() - 1);
    return dia.format(inicio) === dia.format(ultimo) ? `todo el ${dia.format(inicio)}` : `del ${dia.format(inicio)} al ${dia.format(ultimo)}`;
  }
  return dia.format(inicio) === dia.format(fin) ? `${dia.format(inicio)} de ${h.format(inicio)} a ${h.format(fin)}` : `del ${dia.format(inicio)} ${h.format(inicio)} al ${dia.format(fin)} ${h.format(fin)}`;
}
