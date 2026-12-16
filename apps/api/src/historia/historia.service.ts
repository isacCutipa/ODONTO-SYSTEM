import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { evoluciones, tratamientos } from '../db/schema';

@Injectable()
export class HistoriaService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async evoluciones(pacienteId: number) {
    const filas = await this.db.query.evoluciones.findMany({
      where: eq(evoluciones.pacienteId, pacienteId),
      with: { doctor: { columns: { nombre: true } } },
      orderBy: desc(evoluciones.fecha),
    });
    return filas.map(({ doctor, ...e }) => ({ ...e, doctor: doctor.nombre }));
  }

  async crearEvolucion(pacienteId: number, doctorId: number, dto: { pieza?: string | null; descripcion: string }) {
    const [e] = await this.db.insert(evoluciones).values({ pacienteId, doctorId, ...dto }).returning();
    return e;
  }

  async tratamientos(pacienteId: number) {
    const filas = await this.db.select().from(tratamientos)
      .where(eq(tratamientos.pacienteId, pacienteId)).orderBy(tratamientos.fase, tratamientos.id);
    return filas.map((t) => ({ ...t, precio: Number(t.precio) }));
  }

  async crearTratamiento(pacienteId: number, dto: { pieza?: string | null; descripcion: string; fase: number; precio: number; procedimientoId?: number | null; caras: ('v' | 'l' | 'm' | 'd' | 'o')[] }) {
    const [t] = await this.db.insert(tratamientos)
      .values({ pacienteId, ...dto, precio: dto.precio.toFixed(2) }).returning();
    return { ...t, precio: Number(t.precio) };
  }

  async cambiarEstadoTratamiento(id: number, estado: 'pendiente' | 'en_proceso' | 'completado') {
    const [t] = await this.db.update(tratamientos).set({ estado }).where(eq(tratamientos.id, id)).returning();
    if (!t) throw new NotFoundException('Tratamiento no encontrado');
    return { ...t, precio: Number(t.precio) };
  }
}
