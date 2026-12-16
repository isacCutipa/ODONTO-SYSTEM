import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { hoyLima, rangoDia, rangoMes } from '../common/fechas';
import { DB, Db } from '../db/db.module';
import { citas, configuracion, movimientosCaja, pacientes, sedes, usuarioSedes, usuarios } from '../db/schema';
import { MARCA_POR_DEFECTO, type Marca } from './marca';

@Injectable()
export class ClinicaService {
  constructor(@Inject(DB) private readonly db: Db) {}

  sedes() {
    return this.db.select().from(sedes).orderBy(sedes.id);
  }

  async web() {
    const [sede] = await this.db.select().from(sedes).orderBy(sedes.id).limit(1);
    const doctores = await this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre, especialidad: usuarios.especialidad, cop: usuarios.cop, color: usuarios.color })
      .from(usuarios)
      .where(and(eq(usuarios.esDoctor, true), eq(usuarios.activo, true), eq(usuarios.enWeb, true)))
      .orderBy(usuarios.id);
    return {
      nombre: sede?.nombre ?? '', direccion: sede?.direccion ?? '', distrito: sede?.distrito ?? null, ciudad: sede?.ciudad ?? null,
      telefono: sede?.telefono ?? null, whatsapp: sede?.whatsapp ?? null, email: sede?.email ?? null,
      horario: sede?.horario ?? null, mapa: sede?.mapa ?? null, turnos: sede?.turnos ?? [], doctores,
    };
  }

  /** Color, logo, letra y lema de la clínica, más su nombre (el de Configuración). Lo usan todas las pantallas. */
  async marca() {
    const [[fila], [sede]] = await Promise.all([
      this.db.select({ valor: configuracion.valor }).from(configuracion).where(eq(configuracion.clave, 'marca')),
      this.db.select({ nombre: sedes.nombre }).from(sedes).orderBy(sedes.id).limit(1),
    ]);
    return { ...MARCA_POR_DEFECTO, ...((fila?.valor as Partial<Marca>) ?? {}), nombre: sede?.nombre || 'Mi clínica' };
  }

  async guardarMarca(marca: Marca) {
    await this.db.insert(configuracion).values({ clave: 'marca', valor: marca })
      .onConflictDoUpdate({ target: configuracion.clave, set: { valor: marca, actualizadoEn: new Date() } });
    return this.marca();
  }

  /** Doctores activos; si se indica sede, solo los que atienden en ella. */
  async doctores(sedeId?: number) {
    const filas = await this.db
      .selectDistinct({
        id: usuarios.id, nombre: usuarios.nombre, especialidad: usuarios.especialidad,
        color: usuarios.color, cop: usuarios.cop, turnos: usuarios.turnos,
      })
      .from(usuarios)
      .innerJoin(usuarioSedes, eq(usuarioSedes.usuarioId, usuarios.id))
      .where(and(
        eq(usuarios.esDoctor, true), eq(usuarios.activo, true),
        sedeId ? eq(usuarioSedes.sedeId, sedeId) : undefined,
      ))
      .orderBy(usuarios.id);
    return filas;
  }

  /** Indicadores de la pantalla de inicio. */
  async resumen(sedeId: number) {
    const hoy = hoyLima();
    const dia = rangoDia(hoy);
    const manana = rangoDia(new Date(dia.hasta.getTime() - 5 * 3600_000).toISOString().slice(0, 10));
    const mes = rangoMes(hoy);

    const [citasHoy] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        confirmadas: sql<number>`count(*) filter (where ${citas.estado} in ('confirmada','en_consulta','atendida'))::int`,
        pendientes: sql<number>`count(*) filter (where ${citas.estado} = 'pendiente')::int`,
      })
      .from(citas)
      .where(and(eq(citas.sedeId, sedeId), gte(citas.inicio, dia.desde), lt(citas.inicio, dia.hasta)));

    const [nuevos] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(pacientes)
      .where(and(gte(pacientes.creadoEn, mes.desde), lt(pacientes.creadoEn, mes.hasta)));

    const [caja] = await this.db
      .select({
        ingresos: sql<string>`coalesce(sum(${movimientosCaja.monto}) filter (where ${movimientosCaja.tipo} = 'ingreso'), 0)`,
      })
      .from(movimientosCaja)
      .where(and(eq(movimientosCaja.sedeId, sedeId), gte(movimientosCaja.fecha, dia.desde), lt(movimientosCaja.fecha, dia.hasta)));

    const [recordatorios] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(citas)
      .where(and(
        eq(citas.sedeId, sedeId), gte(citas.inicio, manana.desde), lt(citas.inicio, manana.hasta),
        sql`${citas.recordatorioEnviadoEn} is null`, sql`${citas.estado} not in ('cancelada', 'no_asistio')`,
      ));

    // Ingresos de los últimos 7 días (para la mini gráfica) y pacientes nuevos del mes pasado (para comparar)
    const hace7 = new Date(dia.desde.getTime() - 6 * 86_400_000);
    const mesAntes = rangoMes(new Date(mes.desde.getTime() - 15 * 86_400_000).toISOString().slice(0, 10));
    const [semana, [nuevosAntes], [atendidas]] = await Promise.all([
      this.db.execute<{ dia: string; monto: string }>(sql`
        select to_char(fecha at time zone 'America/Lima', 'YYYY-MM-DD') dia, sum(monto) monto from movimientos_caja
        where sede_id = ${sedeId} and tipo = 'ingreso' and fecha >= ${hace7} and fecha < ${dia.hasta} group by 1`),
      this.db.select({ total: sql<number>`count(*)::int` }).from(pacientes)
        .where(and(gte(pacientes.creadoEn, mesAntes.desde), lt(pacientes.creadoEn, mesAntes.hasta))),
      this.db.select({ total: sql<number>`count(*)::int` }).from(citas)
        .where(and(eq(citas.sedeId, sedeId), gte(citas.inicio, dia.desde), lt(citas.inicio, dia.hasta), eq(citas.estado, 'atendida'))),
    ]);
    const porDia = new Map(semana.rows.map((r) => [r.dia, Number(r.monto)]));
    const ingresosSemana = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(hace7.getTime() + i * 86_400_000 + 12 * 3600_000).toISOString().slice(0, 10);
      return { dia: d, monto: porDia.get(d) ?? 0 };
    });

    return {
      fecha: hoy,
      citasHoy: { ...citasHoy, atendidas: atendidas.total },
      pacientesNuevosMes: nuevos.total,
      pacientesNuevosMesAnterior: nuevosAntes.total,
      ingresosHoy: Number(caja.ingresos),
      ingresosSemana,
      recordatoriosPorEnviar: recordatorios.total,
    };
  }
}
