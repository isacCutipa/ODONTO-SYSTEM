import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { UsuarioSesion } from '../auth/auth.decorators';
import { hoyLima } from '../common/fechas';
import { DB, Db } from '../db/db.module';
import { cuotas, descuentos, movimientosCaja, tratamientos } from '../db/schema';

export type MetodoPago = 'efectivo' | 'yape' | 'plin' | 'tarjeta' | 'transferencia';
export const dinero = (v: string | number | null) => Math.round(Number(v ?? 0) * 100) / 100;

export interface PagoDto {
  monto: number; metodo: MetodoPago; concepto?: string | null;
  descuento?: { monto: number; porcentaje?: number | null; motivo?: string | null } | null;
}
export interface Contexto { sedeId: number; doctorId: number | null; atencionId: number | null; conceptoPorDefecto: string }

/**
 * La cuenta del paciente: lo que cuesta el tratamiento, lo que ya se hizo, los descuentos,
 * lo pagado y el cronograma de cuotas. Todo se calcula al vuelo, no se guardan saldos.
 */
@Injectable()
export class CuentaService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async cuenta(pacienteId: number) {
    const [[t], [p], [d], filasCuotas] = await Promise.all([
      this.db.select({
        plan: sql<string>`coalesce(sum(${tratamientos.precio}), 0)`,
        realizado: sql<string>`coalesce(sum(${tratamientos.precio}) filter (where ${tratamientos.estado} = 'completado'), 0)`,
      }).from(tratamientos).where(eq(tratamientos.pacienteId, pacienteId)),
      this.db.select({ pagado: sql<string>`coalesce(sum(${movimientosCaja.monto}), 0)` })
        .from(movimientosCaja).where(and(eq(movimientosCaja.pacienteId, pacienteId), eq(movimientosCaja.tipo, 'ingreso'))),
      this.db.select({
        plan: sql<string>`coalesce(sum(${descuentos.monto}) filter (where ${descuentos.alcance} = 'plan'), 0)`,
        cobros: sql<string>`coalesce(sum(${descuentos.monto}) filter (where ${descuentos.alcance} = 'cobro'), 0)`,
      }).from(descuentos).where(eq(descuentos.pacienteId, pacienteId)),
      this.db.select().from(cuotas).where(eq(cuotas.pacienteId, pacienteId)).orderBy(asc(cuotas.vence), asc(cuotas.numero)),
    ]);
    const totalPlan = dinero(t.plan), totalRealizado = dinero(t.realizado), totalPagado = dinero(p.pagado);
    const descuentoPlan = dinero(d.plan), descuentoCobros = dinero(d.cobros);
    const totalNeto = dinero(totalPlan - descuentoPlan - descuentoCobros);
    // El descuento al tratamiento se reparte en proporción a lo que ya se hizo
    const descuentoPlanAplicado = totalPlan > 0 ? (descuentoPlan * totalRealizado) / totalPlan : 0;

    // Los pagos (y los descuentos dados al cobrar) se aplican a las cuotas en orden de vencimiento
    let disponible = totalPagado + descuentoCobros;
    const hoy = hoyLima();
    const cronograma = filasCuotas.map((c) => {
      const monto = dinero(c.monto);
      const pagado = dinero(Math.min(monto, Math.max(0, disponible)));
      disponible = dinero(disponible - pagado);
      const estado = pagado >= monto ? 'pagada' : c.vence < hoy ? 'vencida' : pagado > 0 ? 'parcial' : 'pendiente';
      return { id: c.id, numero: c.numero, monto, vence: c.vence, nota: c.nota, pagado, falta: dinero(monto - pagado), estado };
    });
    const proxima = cronograma.find((c) => c.estado !== 'pagada') ?? null;

    return {
      totalPlan, totalRealizado, totalPagado, descuentoPlan, descuentoCobros, totalNeto,
      /** Lo que deben sumar las cuotas: el tratamiento menos su descuento. */
      baseCuotas: dinero(totalPlan - descuentoPlan),
      /** Lo que debe hoy por lo ya realizado (negativo = saldo a favor). */
      saldo: dinero(totalRealizado - descuentoPlanAplicado - descuentoCobros - totalPagado),
      /** Lo que falta pagar para cubrir todo el tratamiento. */
      pendientePlan: dinero(Math.max(0, totalNeto - totalPagado)),
      cuotas: cronograma,
      proximaCuota: proxima && { numero: proxima.numero, falta: proxima.falta, vence: proxima.vence, vencida: proxima.estado === 'vencida' },
    };
  }

  /**
   * Estado de cuenta tipo banco: cada procedimiento hecho suma (cargo), cada pago o descuento resta (abono),
   * con el saldo después de cada movimiento. El saldo final es el mismo que `cuenta().saldo`.
   */
  async estadoCuenta(pacienteId: number) {
    const [cuenta, hechos, pagos, descs] = await Promise.all([
      this.cuenta(pacienteId),
      this.db.query.tratamientos.findMany({
        where: and(eq(tratamientos.pacienteId, pacienteId), eq(tratamientos.estado, 'completado'), isNotNull(tratamientos.realizadoEn)),
        columns: { id: true, descripcion: true, pieza: true, precio: true, realizadoEn: true, atencionId: true },
      }),
      this.db.query.movimientosCaja.findMany({
        where: and(eq(movimientosCaja.pacienteId, pacienteId), eq(movimientosCaja.tipo, 'ingreso')),
        with: { doctor: { columns: { nombre: true } } },
      }),
      this.descuentos(pacienteId),
    ]);
    // El descuento al tratamiento rebaja cada procedimiento en la misma proporción
    const factor = cuenta.totalPlan > 0 ? 1 - cuenta.descuentoPlan / cuenta.totalPlan : 1;
    type Mov = { id: string; fecha: string; tipo: 'cargo' | 'pago' | 'descuento'; detalle: string; nota: string | null; monto: number; metodo?: MetodoPago; atencionId?: number | null };
    const movs: Mov[] = [
      ...hechos.map((t): Mov => ({
        id: `t${t.id}`, fecha: t.realizadoEn!.toISOString(), tipo: 'cargo', atencionId: t.atencionId,
        detalle: t.pieza && /^\d+$/.test(t.pieza) && !t.descripcion.includes(t.pieza) ? `${t.descripcion} · pieza ${t.pieza}` : t.descripcion,
        nota: factor < 1 ? `Con descuento del tratamiento (precio ${dinero(t.precio).toFixed(2)})` : null,
        monto: Number(t.precio) * factor,
      })),
      ...pagos.map((m): Mov => ({
        id: `p${m.id}`, fecha: m.fecha.toISOString(), tipo: 'pago', metodo: m.metodo as MetodoPago, atencionId: m.atencionId,
        detalle: m.concepto, nota: m.doctor?.nombre ?? null, monto: -Number(m.monto),
      })),
      ...descs.filter((d) => d.alcance === 'cobro').map((d): Mov => ({
        id: `d${d.id}`, fecha: d.creadoEn.toISOString(), tipo: 'descuento',
        detalle: `Descuento${d.porcentaje ? ` ${d.porcentaje}%` : ''}`, nota: d.motivo || null, monto: -d.monto,
      })),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.tipo === 'cargo' ? -1 : 1));

    let saldo = 0;
    const conSaldo = movs.map((m) => { saldo += m.monto; return { ...m, monto: dinero(m.monto), saldo: dinero(saldo) }; });

    // Desde cuándo debe: los abonos pagan los cargos más antiguos primero
    let abonos = -movs.filter((m) => m.monto < 0).reduce((s, m) => s + m.monto, 0);
    let debeDesde: string | null = null;
    let cargosSinPagar = 0;
    for (const m of movs.filter((x) => x.tipo === 'cargo')) {
      if (abonos + 0.005 >= m.monto) { abonos -= m.monto; continue; }
      abonos = 0; cargosSinPagar++;
      debeDesde ??= m.fecha;
    }
    return { cuenta, movimientos: conSaldo.reverse(), debeDesde: cuenta.saldo > 0 ? debeDesde : null, cargosSinPagar: cuenta.saldo > 0 ? cargosSinPagar : 0 };
  }

  descuentos(pacienteId: number) {
    return this.db.query.descuentos.findMany({ where: eq(descuentos.pacienteId, pacienteId), orderBy: asc(descuentos.creadoEn) })
      .then((l) => l.map((x) => ({ ...x, monto: dinero(x.monto), porcentaje: x.porcentaje === null ? null : dinero(x.porcentaje) })));
  }

  /** Registra un pago (con su descuento, si lo hay). Sirve dentro y fuera de una atención. */
  async pagar(pacienteId: number, dto: PagoDto, ctx: Contexto, u: UsuarioSesion) {
    const desc = dto.descuento && dto.descuento.monto > 0 ? dto.descuento : null;
    if (dto.monto <= 0 && !desc) throw new BadRequestException('El monto debe ser mayor a cero');
    return this.db.transaction(async (tx) => {
      let movimientoId: number | null = null;
      if (dto.monto > 0) {
        const [m] = await tx.insert(movimientosCaja).values({
          sedeId: ctx.sedeId, tipo: 'ingreso', metodo: dto.metodo, monto: dto.monto.toFixed(2),
          concepto: dto.concepto?.trim() || ctx.conceptoPorDefecto,
          pacienteId, doctorId: ctx.doctorId, atencionId: ctx.atencionId, registradoPor: u.id,
        }).returning({ id: movimientosCaja.id });
        movimientoId = m.id;
      }
      if (desc) {
        await tx.insert(descuentos).values({
          pacienteId, alcance: 'cobro', monto: desc.monto.toFixed(2), porcentaje: desc.porcentaje?.toFixed(2) ?? null,
          motivo: desc.motivo?.trim() ?? '', atencionId: ctx.atencionId, movimientoId, creadoPor: u.id,
        });
      }
    });
  }

  /** Descuento al tratamiento completo, en soles o en porcentaje del total del plan. */
  async descuentoPlan(pacienteId: number, dto: { monto?: number | null; porcentaje?: number | null; motivo?: string | null }, u: UsuarioSesion) {
    const { totalPlan } = await this.cuenta(pacienteId);
    const monto = dto.porcentaje ? dinero((totalPlan * dto.porcentaje) / 100) : dinero(dto.monto ?? 0);
    if (monto <= 0) throw new BadRequestException('El descuento debe ser mayor a cero');
    if (monto > totalPlan) throw new BadRequestException('El descuento no puede ser mayor que el total del tratamiento');
    await this.db.insert(descuentos).values({
      pacienteId, alcance: 'plan', monto: monto.toFixed(2), porcentaje: dto.porcentaje?.toFixed(2) ?? null,
      motivo: dto.motivo?.trim() ?? '', creadoPor: u.id,
    });
  }

  async quitarDescuento(pacienteId: number, id: number) {
    const [d] = await this.db.delete(descuentos).where(and(eq(descuentos.id, id), eq(descuentos.pacienteId, pacienteId))).returning();
    if (!d) throw new NotFoundException('Descuento no encontrado');
  }

  /** Reemplaza el cronograma de cuotas (el que lo arma decide montos y fechas). */
  async guardarCuotas(pacienteId: number, lista: { monto: number; vence: string; nota?: string | null }[]) {
    await this.db.transaction(async (tx) => {
      await tx.delete(cuotas).where(eq(cuotas.pacienteId, pacienteId));
      if (lista.length) {
        await tx.insert(cuotas).values(lista.map((c, i) => ({
          pacienteId, numero: i + 1, monto: c.monto.toFixed(2), vence: c.vence, nota: c.nota?.trim() ?? '',
        })));
      }
    });
  }
}
