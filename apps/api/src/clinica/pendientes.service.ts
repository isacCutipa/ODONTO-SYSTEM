import { Inject, Injectable } from '@nestjs/common';
import { sql, SQL } from 'drizzle-orm';
import { UsuarioSesion } from '../auth/auth.decorators';
import { hoyLima, rangoDia } from '../common/fechas';
import { DB, Db } from '../db/db.module';
import { PacientesService } from '../pacientes/pacientes.service';

type Fila = Record<string, unknown>;

/**
 * "Lo que toca hoy" en la pantalla de Inicio: cada bloque es algo que alguien tiene que hacer.
 * Recepción y administración ven toda la sede; el doctor, lo suyo.
 */
@Injectable()
export class PendientesService {
  constructor(@Inject(DB) private readonly db: Db, private readonly pacientes: PacientesService) {}

  private async filas<T = Fila>(q: SQL) {
    const { rows } = await this.db.execute(q);
    return rows as T[];
  }

  async pendientes(u: UsuarioSesion) {
    const hoy = hoyLima();
    const dia = rangoDia(hoy);
    const manana = rangoDia(new Date(dia.hasta.getTime() + 12 * 3600_000).toISOString().slice(0, 10));
    const doctor = u.rol === 'doctor' ? u.id : null;
    const delDoctor = doctor ? sql`and c.doctor_id = ${doctor}` : sql``;
    const mmdd = hoy.slice(5);

    const [porConfirmar, piden, citasHoy, proximas, cumple, cajaAyer, panel] = await Promise.all([
      // Citas de hoy y mañana que el paciente aún no confirma
      this.filas<{ id: number; inicio: Date; paciente_id: number; nombre: string; telefono: string | null; doctor: string; enviado: boolean }>(sql`
        select c.id, c.inicio, c.paciente_id, p.nombres || ' ' || p.apellidos nombre, p.telefono, u.nombre doctor,
               c.recordatorio_enviado_en is not null enviado
        from citas c join pacientes p on p.id = c.paciente_id join usuarios u on u.id = c.doctor_id
        where c.sede_id = ${u.sedeId} and c.estado = 'pendiente' and c.inicio >= ${new Date()} and c.inicio < ${manana.hasta} ${delDoctor}
        order by c.inicio limit 30`),
      // Pacientes que pidieron otra fecha desde su enlace
      this.filas<{ id: number; inicio: Date; paciente_id: number; nombre: string; telefono: string | null; solicitud: string | null }>(sql`
        select c.id, c.inicio, c.paciente_id, p.nombres || ' ' || p.apellidos nombre, p.telefono, c.solicitud
        from citas c join pacientes p on p.id = c.paciente_id
        where c.sede_id = ${u.sedeId} and c.estado = 'reprogramar' and c.inicio >= ${dia.desde} ${delDoctor}
        order by c.inicio limit 20`),
      this.filas<{ paciente_id: number; inicio: Date }>(sql`
        select c.paciente_id, c.inicio from citas c
        where c.sede_id = ${u.sedeId} and c.inicio >= ${dia.desde} and c.inicio < ${dia.hasta}
          and c.estado not in ('cancelada', 'no_asistio') ${delDoctor}`),
      // Si hoy no hay citas: las próximas, para que el Inicio no quede vacío
      this.filas<{ id: number; inicio: Date; fin: Date; paciente_id: number; nombre: string; motivo: string; estado: string; doctor: string; color: string }>(sql`
        select c.id, c.inicio, c.fin, c.paciente_id, p.nombres || ' ' || p.apellidos nombre, c.motivo, c.estado, u.nombre doctor, u.color
        from citas c join pacientes p on p.id = c.paciente_id join usuarios u on u.id = c.doctor_id
        where c.sede_id = ${u.sedeId} and c.inicio >= ${dia.hasta} and c.estado not in ('cancelada', 'no_asistio') ${delDoctor}
        order by c.inicio limit 8`),
      this.filas<{ id: number; nombre: string; telefono: string | null; fecha: string }>(sql`
        select p.id, p.nombres || ' ' || p.apellidos nombre, p.telefono, p.fecha_nacimiento::text fecha from pacientes p
        where to_char(p.fecha_nacimiento, 'MM-DD') = ${mmdd}
          ${doctor ? sql`and exists (select 1 from citas c where c.paciente_id = p.id and c.doctor_id = ${doctor})` : sql``}
        order by p.nombres limit 20`),
      // ¿Quedó la caja de ayer (o del último día con movimientos) sin cerrar?
      u.rol === 'doctor' ? Promise.resolve([]) : this.filas<{ fecha: string; movimientos: number }>(sql`
        select to_char(m.fecha at time zone 'America/Lima', 'YYYY-MM-DD') fecha, count(*)::int movimientos from movimientos_caja m
        where m.sede_id = ${u.sedeId} and m.fecha < ${dia.desde} and m.fecha >= ${new Date(dia.desde.getTime() - 7 * 86_400_000)}
          and not exists (select 1 from cierres_caja k where k.sede_id = m.sede_id and k.fecha = (m.fecha at time zone 'America/Lima')::date)
        group by 1 order by 1 desc limit 3`),
      this.pacientes.panel({ segmento: 'sin_cita', doctorId: doctor ?? undefined, orden: 'ultima', dir: 'desc' }),
    ]);

    // Deudores que vienen hoy: buen momento para cobrar
    const vienen = new Map(citasHoy.map((c) => [c.paciente_id, new Date(c.inicio).toISOString()]));
    let cobrarHoy: { id: number; nombre: string; saldo: number; inicio: string }[] = [];
    if (vienen.size) {
      const { filas } = await this.pacientes.panel({ segmento: 'deuda', todos: true, doctorId: doctor ?? undefined });
      cobrarHoy = filas.filter((p) => vienen.has(p.id))
        .map((p) => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}`, saldo: p.saldo, inicio: vienen.get(p.id)! }))
        .sort((a, b) => a.inicio.localeCompare(b.inicio));
    }

    const iso = (d: Date) => new Date(d).toISOString();
    return {
      porConfirmar: porConfirmar.map((c) => ({ id: c.id, inicio: iso(c.inicio), pacienteId: c.paciente_id, nombre: c.nombre, telefono: c.telefono, doctor: c.doctor, enviado: c.enviado })),
      pidenOtraFecha: piden.map((c) => ({ id: c.id, inicio: iso(c.inicio), pacienteId: c.paciente_id, nombre: c.nombre, telefono: c.telefono, solicitud: c.solicitud })),
      cobrarHoy,
      sinCita: {
        total: panel.conteos.sin_cita,
        lista: panel.filas.slice(0, 5).map((p) => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}`, telefono: p.telefono, pendientes: p.tratamientos.pendientes, ultimaVisita: p.ultimaVisita })),
      },
      cumpleanos: cumple.map((p) => ({ id: p.id, nombre: p.nombre, telefono: p.telefono, edad: Number(hoy.slice(0, 4)) - Number(p.fecha.slice(0, 4)) })),
      proximas: proximas.map((c) => ({ id: c.id, inicio: iso(c.inicio), fin: iso(c.fin), pacienteId: c.paciente_id, nombre: c.nombre, motivo: c.motivo, estado: c.estado, doctor: c.doctor, color: c.color })),
      cajaSinCerrar: cajaAyer,
    };
  }
}
