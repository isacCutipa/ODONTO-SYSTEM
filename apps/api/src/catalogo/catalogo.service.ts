import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq, sql } from 'drizzle-orm';
import { dinero } from '../cuenta/cuenta.service';
import { DB, Db } from '../db/db.module';
import { procedimientos, tratamientos, type EfectoProcedimiento, type Regla } from '../db/schema';

export interface ProcedimientoDto {
  nombre: string; categoria: string; precio: number; precioPorPieza: boolean; duracionMin: number;
  efecto: EfectoProcedimiento | null; reglas: Regla[]; medicamentoIds: number[]; activo: boolean;
}

/** Catálogo de tratamientos que maneja cada clínica: nombre, precio, duración, efecto y reglas. */
@Injectable()
export class CatalogoService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Todos (también los desactivados) con cuántas veces se han usado. */
  async todos() {
    const usos = this.db.$with('usos').as(
      this.db.select({ procedimientoId: tratamientos.procedimientoId, n: sql<number>`count(*)::int`.as('n') })
        .from(tratamientos).groupBy(tratamientos.procedimientoId),
    );
    const filas = await this.db.with(usos).select({ p: procedimientos, usos: sql<number>`coalesce(${usos.n}, 0)` })
      .from(procedimientos).leftJoin(usos, eq(usos.procedimientoId, procedimientos.id))
      .orderBy(asc(procedimientos.categoria), asc(procedimientos.nombre));
    return filas.map(({ p, usos: n }) => ({ ...p, precio: dinero(p.precio), usos: Number(n) }));
  }

  async crear(dto: ProcedimientoDto) {
    const [p] = await this.db.insert(procedimientos).values({ ...dto, precio: dto.precio.toFixed(2) }).returning();
    return { ...p, precio: dinero(p.precio), usos: 0 };
  }

  async actualizar(id: number, dto: Partial<ProcedimientoDto>) {
    const { precio, ...resto } = dto;
    const [p] = await this.db.update(procedimientos)
      .set({ ...resto, ...(precio !== undefined && { precio: precio.toFixed(2) }) })
      .where(eq(procedimientos.id, id)).returning();
    if (!p) throw new NotFoundException('Tratamiento no encontrado');
    return this.todos().then((l) => l.find((x) => x.id === id)!);
  }

  /** Si ya se usó en algún plan, solo se desactiva (para no romper historias); si no, se borra. */
  async eliminar(id: number) {
    const [{ n }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(tratamientos).where(eq(tratamientos.procedimientoId, id));
    if (Number(n) > 0) {
      await this.db.update(procedimientos).set({ activo: false }).where(eq(procedimientos.id, id));
      return { eliminado: false, desactivado: true };
    }
    const [p] = await this.db.delete(procedimientos).where(eq(procedimientos.id, id)).returning();
    if (!p) throw new NotFoundException('Tratamiento no encontrado');
    return { eliminado: true, desactivado: false };
  }
}
