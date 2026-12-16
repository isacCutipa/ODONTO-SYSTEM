import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { medicamentos, procedimientos, recetas, type ItemReceta } from '../db/schema';
import { MEDICAMENTOS_BASICOS, SUGERIDOS_POR_TRATAMIENTO } from './basicos';

export type MedicamentoDto = Omit<typeof medicamentos.$inferInsert, 'id'>;
export interface RecetaDto { pacienteId: number; atencionId?: number | null; diagnostico: string; items: ItemReceta[]; indicaciones: string }

/** Recetas digitales y el catálogo de medicamentos. */
@Injectable()
export class RecetasService {
  constructor(@Inject(DB) private readonly db: Db) {}

  medicamentos() {
    return this.db.select().from(medicamentos).orderBy(asc(medicamentos.grupo), asc(medicamentos.nombre));
  }

  /**
   * Agrega los medicamentos comunes que falten (no toca los que ya existen) y, en los tratamientos
   * sin medicamentos sugeridos, pone los habituales. No borra nada.
   */
  async cargarBasicos() {
    const existentes = await this.db.select().from(medicamentos);
    const faltan = MEDICAMENTOS_BASICOS.filter((b) => !existentes.some((e) => e.nombre.toLowerCase() === b.nombre.toLowerCase()));
    const nuevos = faltan.length ? await this.db.insert(medicamentos).values(faltan).returning() : [];
    const todos = [...existentes, ...nuevos];
    const procs = await this.db.select().from(procedimientos);
    let enlazados = 0;
    for (const [nombre, lista] of Object.entries(SUGERIDOS_POR_TRATAMIENTO)) {
      const p = procs.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
      if (!p || p.medicamentoIds.length) continue;
      const ids = lista.map((n) => todos.find((m) => m.nombre === n)?.id).filter((x): x is number => !!x);
      if (ids.length) { await this.db.update(procedimientos).set({ medicamentoIds: ids }).where(eq(procedimientos.id, p.id)); enlazados++; }
    }
    return { agregados: nuevos.length, tratamientosEnlazados: enlazados };
  }

  async crearMedicamento(dto: MedicamentoDto) {
    const [m] = await this.db.insert(medicamentos).values(dto).returning();
    return m;
  }

  async editarMedicamento(id: number, dto: Partial<MedicamentoDto>) {
    const [m] = await this.db.update(medicamentos).set(dto).where(eq(medicamentos.id, id)).returning();
    if (!m) throw new NotFoundException('Medicamento no encontrado');
    return m;
  }

  dePaciente(pacienteId: number) {
    return this.db.query.recetas.findMany({
      where: eq(recetas.pacienteId, pacienteId), orderBy: desc(recetas.creadoEn),
      with: { doctor: { columns: { id: true, nombre: true } } },
    });
  }

  /** Todo lo que necesita la hoja de la receta: paciente, doctor (con COP) y la clínica. */
  async obtener(id: number) {
    const r = await this.db.query.recetas.findFirst({
      where: eq(recetas.id, id),
      with: {
        paciente: { columns: { id: true, nombres: true, apellidos: true, dni: true, tipoDocumento: true, fechaNacimiento: true, alergias: true, telefono: true, hc: true } },
        doctor: { columns: { id: true, nombre: true, especialidad: true, cop: true, color: true } },
        sede: true,
      },
    });
    if (!r) throw new NotFoundException('Receta no encontrada');
    return r;
  }

  async crear(dto: RecetaDto, doctorId: number, sedeId: number) {
    const [r] = await this.db.insert(recetas).values({ ...dto, atencionId: dto.atencionId ?? null, doctorId, sedeId }).returning();
    return this.obtener(r.id);
  }

  async editar(id: number, dto: Partial<RecetaDto>) {
    const [r] = await this.db.update(recetas).set(dto).where(eq(recetas.id, id)).returning();
    if (!r) throw new NotFoundException('Receta no encontrada');
    return this.obtener(r.id);
  }
}
