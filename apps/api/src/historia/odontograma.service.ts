import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { atenciones, Cara, Caras, odontogramaHistorial, odontogramaInstantaneas, odontogramaPiezas, odontogramaProtesis, pacientes, Sigla } from '../db/schema';

export type EstadoPieza = 'extraccion' | 'ausente' | 'corona' | 'endodoncia' | 'implante';
export interface PiezaDto { caras: Caras; estado: EstadoPieza | null; nota?: string | null; siglas?: Sigla[] }

const NOMBRE_CARA: Record<Cara, string> = {
  v: 'vestibular', l: 'lingual/palatina', m: 'mesial', d: 'distal', o: 'oclusal/incisal',
};
const NOMBRE_ESTADO: Record<EstadoPieza, string> = {
  extraccion: 'Extracción indicada', ausente: 'Pieza ausente', corona: 'Corona',
  endodoncia: 'Endodoncia', implante: 'Implante',
};

/** Numeración FDI válida: permanentes 11–48 y temporales 51–85. */
export function piezaValida(n: number): boolean {
  const cuadrante = Math.floor(n / 10);
  const posicion = n % 10;
  if (cuadrante >= 1 && cuadrante <= 4) return posicion >= 1 && posicion <= 8;
  if (cuadrante >= 5 && cuadrante <= 8) return posicion >= 1 && posicion <= 5;
  return false;
}

// Filas del odontograma en el orden en que se dibujan (de la derecha del paciente a su izquierda)
const FILAS = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
];

/** Piezas que abarca una prótesis entre dos extremos, o null si no están en la misma arcada. */
export function tramo(a: number, b: number): number[] | null {
  const fila = FILAS.find((f) => f.includes(a) && f.includes(b));
  if (!fila) return null;
  const [i, j] = [fila.indexOf(a), fila.indexOf(b)].sort((x, y) => x - y);
  return fila.slice(i, j + 1);
}

export type EstadoProtesis = 'bueno' | 'malo';
const NOMBRE_ESTADO_PROTESIS: Record<EstadoProtesis, string> = { bueno: 'buen estado', malo: 'mal estado' };

@Injectable()
export class OdontogramaService {
  constructor(@Inject(DB) private readonly db: Db) {}

  obtener(pacienteId: number) {
    return this.db
      .select({
        pieza: odontogramaPiezas.pieza, caras: odontogramaPiezas.caras,
        estado: odontogramaPiezas.estado, nota: odontogramaPiezas.nota, siglas: odontogramaPiezas.siglas,
      })
      .from(odontogramaPiezas)
      .where(eq(odontogramaPiezas.pacienteId, pacienteId))
      .orderBy(odontogramaPiezas.pieza);
  }

  async historial(pacienteId: number, pieza?: number) {
    const filas = await this.db.query.odontogramaHistorial.findMany({
      where: and(
        eq(odontogramaHistorial.pacienteId, pacienteId),
        pieza ? eq(odontogramaHistorial.pieza, pieza) : undefined,
      ),
      with: { usuario: { columns: { nombre: true } } },
      orderBy: desc(odontogramaHistorial.fecha),
      limit: 100,
    });
    return filas.map((f) => ({ id: f.id, pieza: f.pieza, cambio: f.cambio, fecha: f.fecha, usuario: f.usuario.nombre }));
  }

  /** Guarda el estado completo de una pieza y registra en el historial qué cambió. */
  async guardarPieza(pacienteId: number, pieza: number, dto: PiezaDto, usuarioId: number, atencionId?: number) {
    await this.validarAtencion(pacienteId, atencionId);
    if (!piezaValida(pieza)) throw new BadRequestException(`La pieza ${pieza} no existe en la numeración FDI`);

    // Incisivos y caninos no tienen cara oclusal en el dibujo (molde MINSA): no se guarda
    if (pieza % 10 <= 3 && dto.caras.o) { const { o: _o, ...resto } = dto.caras; dto = { ...dto, caras: resto }; }

    return this.db.transaction(async (tx) => {
      const [antes] = await tx.select().from(odontogramaPiezas)
        .where(and(eq(odontogramaPiezas.pacienteId, pacienteId), eq(odontogramaPiezas.pieza, pieza)));

      // Si no se mandan las siglas, se conservan las que ya tenía
      const siglas = dto.siglas ?? antes?.siglas ?? [];
      const cambios = describirCambios(antes ? { caras: antes.caras, estado: antes.estado, nota: antes.nota, siglas: antes.siglas } : null, { ...dto, siglas });
      const valores = {
        caras: dto.caras, estado: dto.estado, nota: dto.nota?.trim() || null, siglas,
        actualizadoPor: usuarioId, actualizadoEn: new Date(),
      };

      const [fila] = await tx.insert(odontogramaPiezas)
        .values({ pacienteId, pieza, ...valores })
        .onConflictDoUpdate({ target: [odontogramaPiezas.pacienteId, odontogramaPiezas.pieza], set: valores })
        .returning();

      if (cambios.length) {
        await tx.insert(odontogramaHistorial)
          .values(cambios.map((cambio) => ({ pacienteId, pieza, cambio, usuarioId, atencionId })));
      }
      return { pieza: fila.pieza, caras: fila.caras, estado: fila.estado, nota: fila.nota, siglas: fila.siglas };
    });
  }

  // ── Prótesis parcial fija ──

  protesis(pacienteId: number) {
    return this.db
      .select({ id: odontogramaProtesis.id, inicio: odontogramaProtesis.inicio, fin: odontogramaProtesis.fin, estado: odontogramaProtesis.estado })
      .from(odontogramaProtesis)
      .where(eq(odontogramaProtesis.pacienteId, pacienteId))
      .orderBy(odontogramaProtesis.id);
  }

  async crearProtesis(pacienteId: number, dto: { inicio: number; fin: number; estado: EstadoProtesis }, usuarioId: number, atencionId?: number) {
    await this.validarAtencion(pacienteId, atencionId);
    const piezas = tramo(dto.inicio, dto.fin);
    if (!piezas) throw new BadRequestException('Las dos piezas deben estar en la misma arcada');
    if (piezas.length < 2) throw new BadRequestException('Una prótesis parcial fija une al menos dos piezas');

    return this.db.transaction(async (tx) => {
      const existentes = await tx.select().from(odontogramaProtesis).where(eq(odontogramaProtesis.pacienteId, pacienteId));
      const choca = existentes.find((p) => tramo(p.inicio, p.fin)?.some((n) => piezas.includes(n)));
      if (choca) throw new ConflictException(`Ya hay una prótesis entre ${choca.inicio} y ${choca.fin}`);

      const [nueva] = await tx.insert(odontogramaProtesis)
        .values({ pacienteId, inicio: piezas[0], fin: piezas[piezas.length - 1], estado: dto.estado, creadoPor: usuarioId })
        .returning();
      const texto = `Prótesis parcial fija ${nueva.inicio}–${nueva.fin} (${NOMBRE_ESTADO_PROTESIS[dto.estado]})`;
      await tx.insert(odontogramaHistorial).values(piezas.map((pieza) => ({ pacienteId, pieza, cambio: texto, usuarioId, atencionId })));
      return { id: nueva.id, inicio: nueva.inicio, fin: nueva.fin, estado: nueva.estado };
    });
  }

  async cambiarEstadoProtesis(pacienteId: number, id: number, estado: EstadoProtesis, usuarioId: number, atencionId?: number) {
    await this.validarAtencion(pacienteId, atencionId);
    return this.db.transaction(async (tx) => {
      const [p] = await tx.update(odontogramaProtesis).set({ estado })
        .where(and(eq(odontogramaProtesis.id, id), eq(odontogramaProtesis.pacienteId, pacienteId))).returning();
      if (!p) throw new NotFoundException('Prótesis no encontrada');
      const texto = `Prótesis ${p.inicio}–${p.fin}: ahora en ${NOMBRE_ESTADO_PROTESIS[estado]}`;
      await tx.insert(odontogramaHistorial).values(tramo(p.inicio, p.fin)!.map((pieza) => ({ pacienteId, pieza, cambio: texto, usuarioId, atencionId })));
      return { id: p.id, inicio: p.inicio, fin: p.fin, estado: p.estado };
    });
  }

  async eliminarProtesis(pacienteId: number, id: number, usuarioId: number, atencionId?: number) {
    await this.validarAtencion(pacienteId, atencionId);
    return this.db.transaction(async (tx) => {
      const [p] = await tx.delete(odontogramaProtesis)
        .where(and(eq(odontogramaProtesis.id, id), eq(odontogramaProtesis.pacienteId, pacienteId))).returning();
      if (!p) throw new NotFoundException('Prótesis no encontrada');
      const texto = `Se quitó la prótesis parcial fija ${p.inicio}–${p.fin}`;
      await tx.insert(odontogramaHistorial).values(tramo(p.inicio, p.fin)!.map((pieza) => ({ pacienteId, pieza, cambio: texto, usuarioId, atencionId })));
      return { id };
    });
  }

  /** Si el cambio se hace dentro de una atención, debe ser de este paciente y seguir abierta. */
  private async validarAtencion(pacienteId: number, atencionId?: number) {
    if (!atencionId) return;
    const [a] = await this.db.select({ pacienteId: atenciones.pacienteId, estado: atenciones.estado })
      .from(atenciones).where(eq(atenciones.id, atencionId));
    if (!a || a.pacienteId !== pacienteId) throw new BadRequestException('La atención no corresponde a este paciente');
    if (a.estado === 'cerrada') throw new ConflictException('La atención ya está cerrada: el odontograma no se puede cambiar desde ella');
  }

  // ── Copias del odontograma ──

  /** Estado actual completo (piezas + prótesis), para guardar una copia. */
  async estadoActual(pacienteId: number) {
    const [piezas, protesis] = await Promise.all([this.obtener(pacienteId), this.protesis(pacienteId)]);
    return { piezas, protesis };
  }

  async guardarCopia(pacienteId: number, tipo: 'inicial' | 'inicio_sesion' | 'cierre_sesion', atencionId?: number) {
    const { piezas, protesis } = await this.estadoActual(pacienteId);
    await this.db.insert(odontogramaInstantaneas).values({ pacienteId, tipo, atencionId, piezas, protesis });
  }

  /**
   * El doctor termina de registrar lo que encontró en la primera visita: esa foto queda como el odontograma inicial.
   * Se puede rehacer durante la misma atención; después ya no cambia.
   */
  async marcarInicial(pacienteId: number, atencionId: number) {
    await this.validarAtencion(pacienteId, atencionId);
    const [previa] = await this.db.select().from(odontogramaInstantaneas)
      .where(and(eq(odontogramaInstantaneas.pacienteId, pacienteId), eq(odontogramaInstantaneas.tipo, 'inicial')));
    if (previa && previa.atencionId !== atencionId) throw new ConflictException('Este paciente ya tiene su odontograma inicial');
    if (previa) await this.db.delete(odontogramaInstantaneas).where(eq(odontogramaInstantaneas.id, previa.id));
    await this.guardarCopia(pacienteId, 'inicial', atencionId);
    return this.instantaneas(pacienteId);
  }

  async tieneInicial(pacienteId: number) {
    const [f] = await this.db.select({ id: odontogramaInstantaneas.id }).from(odontogramaInstantaneas)
      .where(and(eq(odontogramaInstantaneas.pacienteId, pacienteId), eq(odontogramaInstantaneas.tipo, 'inicial')));
    return !!f;
  }

  async especificaciones(pacienteId: number) {
    const [p] = await this.db.select({ texto: pacientes.especificacionesOdontograma }).from(pacientes).where(eq(pacientes.id, pacienteId));
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return { texto: p.texto ?? '' };
  }

  async guardarEspecificaciones(pacienteId: number, texto: string) {
    const [p] = await this.db.update(pacientes).set({ especificacionesOdontograma: texto.trim() || null })
      .where(eq(pacientes.id, pacienteId)).returning({ texto: pacientes.especificacionesOdontograma });
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return { texto: p.texto ?? '' };
  }

  instantaneas(pacienteId: number) {
    return this.db.select().from(odontogramaInstantaneas)
      .where(eq(odontogramaInstantaneas.pacienteId, pacienteId)).orderBy(odontogramaInstantaneas.id);
  }
}


function describirCambios(antes: PiezaDto | null, ahora: PiezaDto): string[] {
  const cambios: string[] = [];
  for (const cara of Object.keys(NOMBRE_CARA) as Cara[]) {
    const a = antes?.caras?.[cara];
    const b = ahora.caras[cara];
    if (a === b) continue;
    if (b) cambios.push(`${b === 'caries' ? 'Caries' : 'Restauración'} en cara ${NOMBRE_CARA[cara]}`);
    else cambios.push(`Se quitó la marca de la cara ${NOMBRE_CARA[cara]}`);
  }
  const ea = antes?.estado ?? null;
  if (ea !== ahora.estado) {
    cambios.push(ahora.estado ? NOMBRE_ESTADO[ahora.estado] : `Se quitó: ${NOMBRE_ESTADO[ea!]}`);
  }
  const na = antes?.nota?.trim() || null;
  const nb = ahora.nota?.trim() || null;
  if (na !== nb) cambios.push(nb ? `Nota: ${nb}` : 'Se borró la nota');
  const sa = (antes?.siglas ?? []).map((x) => x.texto).join(' ');
  const sb = (ahora.siglas ?? []).map((x) => x.texto).join(' ');
  if (sa !== sb) cambios.push(sb ? `Siglas: ${sb}` : 'Se quitaron las siglas');
  return cambios;
}
