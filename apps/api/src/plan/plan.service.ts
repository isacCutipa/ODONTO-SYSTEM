import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { CuentaService, dinero } from '../cuenta/cuenta.service';
import { DB, Db } from '../db/db.module';
import { Cara, citas, procedimientos, tratamientos, usuarios, type Hallazgo } from '../db/schema';
import { hallazgosDe, mejorPara } from '../catalogo/recomendar';
import { OdontogramaService, tramo } from '../historia/odontograma.service';

const NOMBRE_CARA: Record<Cara, string> = { v: 'vestibular', l: 'palatina/lingual', m: 'mesial', d: 'distal', o: 'oclusal' };
const MAX_MIN_SESION = 60; // al repartir en sesiones, cada una dura como máximo una hora

/**
 * Plan de tratamiento: se arma desde el odontograma, se reparte en sesiones
 * y cada sesión se agenda como una cita que ya sabe qué procedimientos toca.
 */
@Injectable()
export class PlanService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly odontograma: OdontogramaService,
    private readonly cuenta: CuentaService,
  ) {}

  /** Todo lo que necesita la pestaña "Plan de tratamiento" en una sola llamada. */
  async obtener(pacienteId: number) {
    const filas = await this.db
      .select({ t: tratamientos, duracionMin: procedimientos.duracionMin, efecto: procedimientos.efecto })
      .from(tratamientos).leftJoin(procedimientos, eq(procedimientos.id, tratamientos.procedimientoId))
      .where(eq(tratamientos.pacienteId, pacienteId)).orderBy(asc(tratamientos.sesion), asc(tratamientos.id));
    const idsCita = [...new Set(filas.map((f) => f.t.citaId).filter((x): x is number => !!x))];
    const lasCitas = idsCita.length
      ? await this.db.select({ id: citas.id, inicio: citas.inicio, fin: citas.fin, estado: citas.estado, doctor: usuarios.nombre, doctorId: usuarios.id })
        .from(citas).innerJoin(usuarios, eq(usuarios.id, citas.doctorId)).where(inArray(citas.id, idsCita))
      : [];
    const [cuenta, descuentos] = await Promise.all([this.cuenta.cuenta(pacienteId), this.cuenta.descuentos(pacienteId)]);
    return {
      tratamientos: filas.map(({ t, duracionMin, efecto }) => ({
        ...t, precio: dinero(t.precio), duracionMin: duracionMin ?? 30, efecto: efecto ?? null,
        cita: lasCitas.find((c) => c.id === t.citaId) ?? null,
      })),
      cuenta, descuentos,
    };
  }

  /**
   * Agrega al plan lo que el odontograma marca y aún no está en el plan, usando las reglas
   * de recomendación que cada doctor configura en el catálogo de tratamientos.
   */
  async desdeOdontograma(pacienteId: number) {
    const [piezas, puentes, plan, catalogo] = await Promise.all([
      this.odontograma.obtener(pacienteId), this.odontograma.protesis(pacienteId),
      this.db.select().from(tratamientos).where(eq(tratamientos.pacienteId, pacienteId)),
      this.db.select().from(procedimientos),
    ]);
    const reglasDe = (id: number | null) => catalogo.find((c) => c.id === id)?.reglas ?? [];
    // Ya está si hay algo pendiente en esa pieza cuyo procedimiento atiende ese hallazgo (o es el mismo)
    const yaEsta = (pieza: number, hallazgo: Hallazgo, procId: number) => plan.some((t) => t.estado !== 'completado'
      && t.pieza === String(pieza) && (t.procedimientoId === procId || reglasDe(t.procedimientoId).some((r) => r.hallazgo === hallazgo)));

    const nuevos: (typeof tratamientos.$inferInsert)[] = [];
    for (const p of piezas) {
      for (const { hallazgo, caras } of hallazgosDe(p)) {
        const proc = mejorPara(catalogo, hallazgo, p.pieza, caras.length);
        if (!proc || yaEsta(p.pieza, hallazgo, proc.id)) continue;
        const conCaras = proc.efecto === 'restauracion' ? caras : [];
        nuevos.push({
          pacienteId, pieza: String(p.pieza), procedimientoId: proc.id, caras: conCaras, precio: proc.precio,
          descripcion: conCaras.length ? `${proc.nombre} (${conCaras.map((c) => NOMBRE_CARA[c]).join(', ')})` : proc.nombre,
        });
      }
    }
    for (const b of puentes.filter((x) => x.estado === 'malo')) {
      const dientes = tramo(b.inicio, b.fin) ?? [];
      const proc = mejorPara(catalogo, 'protesis_mala', null);
      if (!proc || !dientes.length) continue;
      const yaPlan = plan.some((t) => t.estado !== 'completado' && dientes.includes(Number(t.pieza))
        && (t.procedimientoId === proc.id || reglasDe(t.procedimientoId).some((r) => r.hallazgo === 'protesis_mala')));
      if (yaPlan) continue;
      nuevos.push({
        pacienteId, pieza: String(dientes[Math.floor(dientes.length / 2)]), procedimientoId: proc.id, caras: [],
        precio: (Number(proc.precio) * (proc.precioPorPieza ? dientes.length : 1)).toFixed(2),
        descripcion: `${proc.nombre.replace(/\s*\(por pieza\)/i, '')} ${b.inicio}–${b.fin}`,
      });
    }
    if (nuevos.length) await this.db.insert(tratamientos).values(nuevos);
    return { agregados: nuevos.length, plan: await this.obtener(pacienteId) };
  }

  /**
   * Reparte en sesiones lo pendiente que aún no tiene cita: primero lo preventivo,
   * luego lo simple y al final lo más largo, sin pasar de una hora por sesión.
   */
  async repartir(pacienteId: number) {
    const { tratamientos: lista } = await this.obtener(pacienteId);
    const agendadas = lista.filter((t) => t.estado !== 'completado' && t.citaId).map((t) => t.sesion ?? 0);
    const libres = lista.filter((t) => t.estado !== 'completado' && !t.citaId);
    const orden: Record<string, number> = { '': 0, restauracion: 1, exodoncia: 2, endodoncia: 3, corona: 4, protesis: 5, implante: 6 };
    libres.sort((a, b) => (orden[a.efecto ?? ''] ?? 9) - (orden[b.efecto ?? ''] ?? 9) || a.duracionMin - b.duracionMin);

    let sesion = Math.max(0, ...agendadas) + 1, usado = 0;
    const cambios: { id: number; sesion: number }[] = [];
    for (const t of libres) {
      if (usado > 0 && usado + t.duracionMin > MAX_MIN_SESION) { sesion++; usado = 0; }
      cambios.push({ id: t.id, sesion });
      usado += t.duracionMin;
    }
    await this.db.transaction(async (tx) => {
      for (const c of cambios) await tx.update(tratamientos).set({ sesion: c.sesion }).where(eq(tratamientos.id, c.id));
    });
    return this.obtener(pacienteId);
  }

  async moverASesion(pacienteId: number, tratamientoId: number, sesion: number | null) {
    const [t] = await this.db.update(tratamientos).set({ sesion })
      .where(and(eq(tratamientos.id, tratamientoId), eq(tratamientos.pacienteId, pacienteId))).returning();
    if (!t) throw new NotFoundException('Tratamiento no encontrado');
    return this.obtener(pacienteId);
  }

  /** Procedimiento puesto a mano en el plan: del catálogo (para su duración y efecto) o escrito libre. */
  async agregarManual(pacienteId: number, dto: { procedimientoId?: number | null; descripcion: string; pieza?: string | null; precio: number; sesion?: number | null }) {
    if (dto.procedimientoId) {
      const [proc] = await this.db.select({ id: procedimientos.id }).from(procedimientos).where(eq(procedimientos.id, dto.procedimientoId));
      if (!proc) throw new NotFoundException('Procedimiento no encontrado en el catálogo');
    }
    await this.db.insert(tratamientos).values({
      pacienteId, procedimientoId: dto.procedimientoId ?? null, descripcion: dto.descripcion, pieza: dto.pieza || null,
      precio: dto.precio.toFixed(2), estado: 'pendiente', sesion: dto.sesion ?? null,
    });
    return this.obtener(pacienteId);
  }

  async editar(pacienteId: number, tratamientoId: number, dto: { precio?: number; descripcion?: string; pieza?: string | null }) {
    const [t] = await this.db.update(tratamientos)
      .set({
        ...(dto.precio !== undefined && { precio: dto.precio.toFixed(2) }), ...(dto.descripcion && { descripcion: dto.descripcion }),
        ...(dto.pieza !== undefined && { pieza: dto.pieza || null }),
      })
      .where(and(eq(tratamientos.id, tratamientoId), eq(tratamientos.pacienteId, pacienteId))).returning();
    if (!t) throw new NotFoundException('Tratamiento no encontrado');
    return this.obtener(pacienteId);
  }

  async quitar(pacienteId: number, tratamientoId: number) {
    const [t] = await this.db.select().from(tratamientos).where(and(eq(tratamientos.id, tratamientoId), eq(tratamientos.pacienteId, pacienteId)));
    if (!t) throw new NotFoundException('Tratamiento no encontrado');
    if (t.estado === 'completado') throw new ConflictException('Ya se realizó: no se puede quitar del plan');
    await this.db.delete(tratamientos).where(eq(tratamientos.id, t.id));
    return this.obtener(pacienteId);
  }

  /** Antes de crear una cita: los procedimientos elegidos deben ser del paciente y estar pendientes. */
  async validarParaCita(pacienteId: number, ids: number[]) {
    if (!ids.length) return;
    const filas = await this.db.select().from(tratamientos).where(inArray(tratamientos.id, ids));
    if (filas.length !== ids.length || filas.some((t) => t.pacienteId !== pacienteId || t.estado === 'completado')) {
      throw new BadRequestException('Algún procedimiento no es de este paciente o ya se realizó');
    }
  }

  async vincularCita(citaId: number, ids: number[]) {
    if (ids.length) await this.db.update(tratamientos).set({ citaId }).where(inArray(tratamientos.id, ids));
  }

  /** Si la cita se cancela, sus procedimientos vuelven a quedar sin agendar. Devuelve cuáles eran. */
  async liberarCita(citaId: number): Promise<number[]> {
    const filas = await this.db.update(tratamientos).set({ citaId: null }).where(eq(tratamientos.citaId, citaId)).returning({ id: tratamientos.id });
    return filas.map((f) => f.id);
  }

  /** Al restaurar una cita: vuelve a tomar los procedimientos que tenía, si siguen pendientes y sin otra cita. */
  async reVincularCita(citaId: number, ids: number[]) {
    if (!ids.length) return;
    await this.db.update(tratamientos).set({ citaId })
      .where(and(inArray(tratamientos.id, ids), isNull(tratamientos.citaId), ne(tratamientos.estado, 'completado')));
  }
}
