import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { consentimientos, plantillasConsentimiento, procedimientos, type Representante } from '../db/schema';
import { PLANTILLAS_BASICAS } from './basicas';

export type PlantillaDto = Omit<typeof plantillasConsentimiento.$inferInsert, 'id'>;
export interface ConsentimientoDto {
  pacienteId: number; plantillaId?: number | null; doctorId?: number | null;
  titulo: string; tipo: 'general' | 'especifico'; riesgo: 'bajo' | 'medio' | 'alto';
  diagnostico: string; procedimiento: string; riesgos: string[]; texto: string;
  representante?: Representante | null; firma?: string | null;
}

/** Consentimientos informados: plantillas editables y los documentos firmados de cada paciente. */
@Injectable()
export class ConsentimientosService {
  constructor(@Inject(DB) private readonly db: Db) {}

  plantillas() {
    return this.db.select().from(plantillasConsentimiento)
      .orderBy(sql`${plantillasConsentimiento.tipo} = 'general' desc`, asc(plantillasConsentimiento.nombre));
  }

  /** Agrega las plantillas que falten (general, exodoncia, endodoncia, implante, blanqueamiento). No borra nada. */
  async cargarBasicas() {
    const existentes = await this.db.select().from(plantillasConsentimiento);
    const procs = await this.db.select().from(procedimientos);
    const nuevas = PLANTILLAS_BASICAS
      .filter((b) => !existentes.some((e) => e.nombre.toLowerCase() === b.nombre.toLowerCase()))
      .map(({ tratamientos, efectos, ...p }) => ({
        ...p,
        procedimientoIds: procs
          .filter((x) => tratamientos.some((n) => n.toLowerCase() === x.nombre.toLowerCase()) || (x.efecto && efectos.includes(x.efecto)))
          .map((x) => x.id),
      }));
    if (nuevas.length) await this.db.insert(plantillasConsentimiento).values(nuevas);
    return { agregadas: nuevas.length };
  }

  async crearPlantilla(dto: PlantillaDto) {
    const [p] = await this.db.insert(plantillasConsentimiento).values(dto).returning();
    return p;
  }

  async editarPlantilla(id: number, dto: Partial<PlantillaDto>) {
    const [p] = await this.db.update(plantillasConsentimiento).set(dto).where(eq(plantillasConsentimiento.id, id)).returning();
    if (!p) throw new NotFoundException('Plantilla no encontrada');
    return p;
  }

  /** Lista liviana (sin las imágenes) para la ficha y los avisos. */
  dePaciente(pacienteId: number) {
    const c = consentimientos;
    return this.db.query.consentimientos.findMany({
      where: eq(c.pacienteId, pacienteId), orderBy: desc(c.creadoEn),
      columns: { firma: false, foto: false, texto: false },
      extras: { conFirma: sql<boolean>`${c.firma} is not null`.as('con_firma'), conFoto: sql<boolean>`${c.foto} is not null`.as('con_foto') },
      with: { doctor: { columns: { id: true, nombre: true } } },
    });
  }

  async obtener(id: number) {
    const c = await this.db.query.consentimientos.findFirst({
      where: eq(consentimientos.id, id),
      with: {
        paciente: { columns: { id: true, nombres: true, apellidos: true, dni: true, tipoDocumento: true, fechaNacimiento: true, telefono: true, email: true, direccion: true, hc: true } },
        doctor: { columns: { id: true, nombre: true, especialidad: true, cop: true } },
        sede: true,
      },
    });
    if (!c) throw new NotFoundException('Consentimiento no encontrado');
    return c;
  }

  async crear(dto: ConsentimientoDto, u: { id: number; esDoctor: boolean; sedeId: number }) {
    const doctorId = dto.doctorId ?? (u.esDoctor ? u.id : null);
    if (!doctorId) throw new BadRequestException('Elige el doctor que informa al paciente');
    const [c] = await this.db.insert(consentimientos).values({
      ...dto, plantillaId: dto.plantillaId ?? null, representante: dto.representante ?? null,
      firma: dto.firma ?? null, firmadoEn: dto.firma ? new Date() : null, doctorId, sedeId: u.sedeId,
    }).returning();
    return this.obtener(c.id);
  }

  /** Firma en pantalla y/o foto de la hoja firmada con huella. */
  async firmar(id: number, dto: { firma?: string | null; foto?: string | null; enPapel?: boolean }) {
    const actual = await this.obtener(id);
    if (actual.revocadoEn) throw new BadRequestException('Este consentimiento fue revocado');
    const cambios: Partial<typeof consentimientos.$inferInsert> = {};
    if (dto.firma !== undefined) cambios.firma = dto.firma;
    if (dto.foto !== undefined) cambios.foto = dto.foto;
    if ((dto.firma || dto.foto || dto.enPapel) && !actual.firmadoEn) cambios.firmadoEn = new Date();
    if (Object.keys(cambios).length) await this.db.update(consentimientos).set(cambios).where(eq(consentimientos.id, id));
    return this.obtener(id);
  }

  async revocar(id: number, revocadoPor: string) {
    const [c] = await this.db.update(consentimientos).set({ revocadoEn: new Date(), revocadoPor })
      .where(eq(consentimientos.id, id)).returning();
    if (!c) throw new NotFoundException('Consentimiento no encontrado');
    return this.obtener(id);
  }
}
