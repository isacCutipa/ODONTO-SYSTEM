import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, lte, lt } from 'drizzle-orm';
import { hoyLima, rangoDia } from '../common/fechas';
import { UsuarioSesion } from '../auth/auth.decorators';
import { DB, Db } from '../db/db.module';
import { cierresCaja, movimientosCaja, usuarios } from '../db/schema';

export interface MovimientoDto {
  tipo: 'ingreso' | 'egreso'; concepto: string; monto: number;
  metodo: 'efectivo' | 'yape' | 'plin' | 'tarjeta' | 'transferencia';
  pacienteId?: number | null; doctorId?: number | null;
}

@Injectable()
export class CajaService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async delDia(fecha: string, sedeId: number) {
    const { desde, hasta } = rangoDia(fecha);
    const movimientos = await this.buscar(and(eq(movimientosCaja.sedeId, sedeId), gte(movimientosCaja.fecha, desde), lt(movimientosCaja.fecha, hasta)));
    return { fecha, resumen: resumir(movimientos), movimientos, cierre: await this.cierreDe(fecha, sedeId) };
  }

  // ───────── Cierre de caja ─────────
  private async cierreDe(fecha: string, sedeId: number) {
    const [c] = await this.db.select({
      id: cierresCaja.id, fecha: cierresCaja.fecha, esperado: cierresCaja.esperado, contado: cierresCaja.contado, digital: cierresCaja.digital,
      nota: cierresCaja.nota, creadoEn: cierresCaja.creadoEn, por: usuarios.nombre,
    }).from(cierresCaja).innerJoin(usuarios, eq(usuarios.id, cierresCaja.cerradoPor))
      .where(and(eq(cierresCaja.sedeId, sedeId), eq(cierresCaja.fecha, fecha)));
    return c ? conDiferencia(c) : null;
  }

  /**
   * Cierra la caja del día: lo que se contó en efectivo contra lo que dice el sistema.
   * Si no cuadra, pide una nota. Recepción cierra una vez; administración puede corregir un cierre.
   */
  async cerrar(fecha: string, dto: { contado: number; nota?: string | null }, u: UsuarioSesion) {
    if (fecha > hoyLima()) throw new BadRequestException('No se puede cerrar un día que aún no llega');
    const { resumen } = await this.delDia(fecha, u.sedeId);
    const esperado = resumen.efectivo;
    const diferencia = redondear(dto.contado - esperado);
    if (Math.abs(diferencia) >= 0.1 && !dto.nota?.trim()) throw new BadRequestException('La caja no cuadra: escribe qué pasó (por ejemplo, "se dio vuelto de más")');
    const valores = {
      esperado: esperado.toFixed(2), contado: dto.contado.toFixed(2), digital: resumen.digital.toFixed(2),
      nota: dto.nota?.trim() ?? '', cerradoPor: u.id, creadoEn: new Date(),
    };
    const previo = await this.cierreDe(fecha, u.sedeId);
    if (previo) {
      if (u.rol !== 'admin') throw new ConflictException(`La caja de ese día ya la cerró ${previo.por}. Si hay que corregirla, pídeselo a administración.`);
      await this.db.update(cierresCaja).set(valores).where(eq(cierresCaja.id, previo.id));
    } else {
      await this.db.insert(cierresCaja).values({ sedeId: u.sedeId, fecha, ...valores });
    }
    return this.cierreDe(fecha, u.sedeId);
  }

  async cierres(desde: string, hasta: string, sedeId: number) {
    const filas = await this.db.select({
      id: cierresCaja.id, fecha: cierresCaja.fecha, esperado: cierresCaja.esperado, contado: cierresCaja.contado, digital: cierresCaja.digital,
      nota: cierresCaja.nota, creadoEn: cierresCaja.creadoEn, por: usuarios.nombre,
    }).from(cierresCaja).innerJoin(usuarios, eq(usuarios.id, cierresCaja.cerradoPor))
      .where(and(eq(cierresCaja.sedeId, sedeId), gte(cierresCaja.fecha, desde), lte(cierresCaja.fecha, hasta)))
      .orderBy(asc(cierresCaja.fecha));
    return filas.map(conDiferencia);
  }

  /** Movimientos entre dos días de Lima (ambos incluidos), para el historial de pagos. */
  async historial(desdeDia: string, hastaDia: string, sedeId: number) {
    const desde = rangoDia(desdeDia).desde, hasta = rangoDia(hastaDia).hasta;
    const movimientos = await this.buscar(and(eq(movimientosCaja.sedeId, sedeId), gte(movimientosCaja.fecha, desde), lt(movimientosCaja.fecha, hasta)), 2000);
    return { desde: desdeDia, hasta: hastaDia, resumen: resumir(movimientos), movimientos, limitado: movimientos.length >= 2000 };
  }

  /** Todos los pagos de un paciente, del más reciente al más antiguo. */
  async delPaciente(pacienteId: number) {
    const movimientos = await this.buscar(eq(movimientosCaja.pacienteId, pacienteId));
    return { resumen: resumir(movimientos), movimientos };
  }

  private async buscar(where: ReturnType<typeof and>, limite?: number) {
    const filas = await this.db.query.movimientosCaja.findMany({
      where,
      with: {
        paciente: { columns: { id: true, nombres: true, apellidos: true, hc: true } },
        doctor: { columns: { id: true, nombre: true } },
      },
      orderBy: desc(movimientosCaja.fecha),
      limit: limite,
    });
    return filas.map((m) => ({ ...m, monto: Number(m.monto) }));
  }

  async registrar(dto: MovimientoDto, sedeId: number, usuarioId: number) {
    const [m] = await this.db.insert(movimientosCaja)
      .values({ ...dto, monto: dto.monto.toFixed(2), sedeId, registradoPor: usuarioId }).returning();
    return { ...m, monto: Number(m.monto) };
  }
}

const redondear = (n: number) => Math.round(n * 100) / 100;
function conDiferencia<T extends { esperado: string; contado: string; digital: string }>(c: T) {
  const esperado = Number(c.esperado), contado = Number(c.contado);
  return { ...c, esperado, contado, digital: Number(c.digital), diferencia: redondear(contado - esperado) };
}
function resumir(movimientos: { tipo: 'ingreso' | 'egreso'; metodo: string; monto: number }[]) {
  const suma = (f: (m: (typeof movimientos)[number]) => boolean) => redondear(movimientos.filter(f).reduce((s, m) => s + m.monto, 0));
  const ingresos = suma((m) => m.tipo === 'ingreso');
  const egresos = suma((m) => m.tipo === 'egreso');
  const efectivo = redondear(suma((m) => m.tipo === 'ingreso' && m.metodo === 'efectivo') - suma((m) => m.tipo === 'egreso' && m.metodo === 'efectivo'));
  return { ingresos, egresos, saldo: redondear(ingresos - egresos), efectivo, digital: redondear(ingresos - egresos - efectivo) };
}
