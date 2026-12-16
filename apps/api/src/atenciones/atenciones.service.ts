import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { hoyLima, rangoDia } from '../common/fechas';
import { UsuarioSesion } from '../auth/auth.decorators';
import { DB, Db } from '../db/db.module';
import {
  atenciones, Cara, citas, descuentos, evoluciones, pacientes, movimientosCaja, odontogramaHistorial, odontogramaInstantaneas,
  procedimientos, tratamientos, type EfectoProcedimiento,
} from '../db/schema';
import { CuentaService, dinero, type PagoDto } from '../cuenta/cuenta.service';
import { OdontogramaService, piezaValida, tramo } from '../historia/odontograma.service';

const fFecha = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' });
const fDia = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short' });
const fHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });

@Injectable()
export class AtencionesService implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly odontograma: OdontogramaService,
    private readonly cuentas: CuentaService,
  ) {}

  // ───────── Atenciones olvidadas ─────────
  private reloj?: ReturnType<typeof setInterval>;
  onModuleInit() {
    // Al arrancar y cada 15 minutos se cierran las atenciones que quedaron abiertas de un día anterior
    setTimeout(() => this.cerrarOlvidadas().catch(() => {}), 5_000);
    this.reloj = setInterval(() => this.cerrarOlvidadas().catch((e) => new Logger('Atenciones').error(e)), 15 * 60_000);
  }
  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  /**
   * Cierra sola cada atención que sigue abierta de un día anterior: guarda lo que se hizo en las notas de evolución
   * (marcado como cierre automático), da la cita por atendida y guarda la copia del odontograma.
   */
  async cerrarOlvidadas() {
    const hoy = rangoDia(hoyLima()).desde;
    const viejas = await this.db.query.atenciones.findMany({
      where: and(eq(atenciones.estado, 'en_curso'), lt(atenciones.inicio, hoy)),
      with: { cita: { columns: { fin: true } } },
    });
    for (const a of viejas) {
      const hechos = await this.db.select({ descripcion: tratamientos.descripcion, pieza: tratamientos.pieza, realizadoEn: tratamientos.realizadoEn })
        .from(tratamientos).where(eq(tratamientos.atencionId, a.id));
      // Termina cuando se hizo lo último, o cuando terminaba la cita, o una hora después de empezar
      const ultimo = Math.max(0, ...hechos.map((h) => h.realizadoEn?.getTime() ?? 0));
      const fin = new Date(Math.max(ultimo, a.cita?.fin.getTime() ?? 0) || a.inicio.getTime() + 3600_000);
      const lineas = [
        a.nota.trim(),
        hechos.length ? `Procedimientos: ${hechos.map((h) => (h.pieza ? `${h.descripcion} (pieza ${h.pieza})` : h.descripcion)).join('; ')}.` : '',
        a.indicaciones.trim() ? `Indicaciones: ${a.indicaciones.trim()}` : '',
        '(Cerrada automáticamente: la atención quedó abierta al terminar el día.)',
      ].filter(Boolean);
      const piezas = [...new Set(hechos.map((h) => h.pieza).filter((p): p is string => !!p))].join(', ');
      await this.db.transaction(async (tx) => {
        // Se vuelve a comprobar dentro de la transacción por si alguien la cerró justo ahora
        const [sigue] = await tx.update(atenciones).set({ estado: 'cerrada', fin, cerradaSola: true })
          .where(and(eq(atenciones.id, a.id), eq(atenciones.estado, 'en_curso'))).returning({ id: atenciones.id });
        if (!sigue) return;
        await tx.insert(evoluciones).values({ pacienteId: a.pacienteId, doctorId: a.doctorId, pieza: piezas || null, descripcion: lineas.join('\n'), atencionId: a.id, fecha: fin });
        if (a.citaId) await tx.update(citas).set({ estado: 'atendida' }).where(eq(citas.id, a.citaId));
      });
      await this.odontograma.guardarCopia(a.pacienteId, 'cierre_sesion', a.id);
      if (!(await this.odontograma.tieneInicial(a.pacienteId))) await this.odontograma.guardarCopia(a.pacienteId, 'inicial', a.id);
      new Logger('Atenciones').log(`Atención ${a.id} cerrada automáticamente (abierta desde ${a.inicio.toISOString()})`);
    }
    return viejas.length;
  }

  /** Lo realizado menos descuentos y pagos; ver CuentaService. */
  cuenta(pacienteId: number) {
    return this.cuentas.cuenta(pacienteId);
  }

  // ───────── Lista de atenciones de un paciente ─────────
  async dePaciente(pacienteId: number) {
    const filas = await this.db.query.atenciones.findMany({
      where: eq(atenciones.pacienteId, pacienteId),
      with: { doctor: { columns: { id: true, nombre: true, color: true } }, sede: { columns: { id: true, nombre: true } } },
      orderBy: desc(atenciones.inicio),
    });
    const ids = filas.map((f) => f.id);
    const [hechos, pagos] = ids.length ? await Promise.all([
      this.db.select({ atencionId: tratamientos.atencionId, descripcion: tratamientos.descripcion, pieza: tratamientos.pieza, precio: tratamientos.precio })
        .from(tratamientos).where(inArray(tratamientos.atencionId, ids)),
      this.db.select({ atencionId: movimientosCaja.atencionId, monto: movimientosCaja.monto })
        .from(movimientosCaja).where(inArray(movimientosCaja.atencionId, ids)),
    ]) : [[], []];
    return {
      cuenta: await this.cuenta(pacienteId),
      atenciones: filas.map((a) => {
        const suyos = hechos.filter((h) => h.atencionId === a.id);
        return {
          id: a.id, inicio: a.inicio, fin: a.fin, estado: a.estado, doctor: a.doctor, sede: a.sede,
          procedimientos: suyos.map((h) => (h.pieza && /^\d+$/.test(h.pieza) ? `${h.descripcion} · ${h.pieza}` : h.descripcion)),
          total: dinero(suyos.reduce((s, h) => s + Number(h.precio), 0)),
          pagado: dinero(pagos.filter((x) => x.atencionId === a.id).reduce((s, x) => s + Number(x.monto), 0)),
        };
      }),
    };
  }

  // ───────── Abrir una atención ─────────
  /**
   * Atenciones que siguen abiertas, para el botón «Continuar atención» que se ve en todo el sistema.
   * El doctor ve las suyas; recepción y administración, todas las de su sede (para cobrar o ayudar).
   */
  async enCurso(u: UsuarioSesion) {
    await this.cerrarOlvidadas();
    const filas = await this.db.query.atenciones.findMany({
      where: and(eq(atenciones.estado, 'en_curso'), u.rol === 'doctor' ? eq(atenciones.doctorId, u.id) : eq(atenciones.sedeId, u.sedeId)),
      columns: { id: true, pacienteId: true, inicio: true },
      with: { paciente: { columns: { nombres: true, apellidos: true } }, doctor: { columns: { nombre: true } } },
      orderBy: desc(atenciones.inicio),
    });
    return filas;
  }

  async abrir(dto: { pacienteId: number; citaId?: number | null }, u: UsuarioSesion) {
    // Si el paciente ya tiene una atención en curso, se continúa esa
    const [abierta] = await this.db.select({ id: atenciones.id }).from(atenciones)
      .where(and(eq(atenciones.pacienteId, dto.pacienteId), eq(atenciones.estado, 'en_curso')));
    if (abierta) return { id: abierta.id, existente: true };

    // Antes de atender, el paciente necesita al menos la historia clínica básica (alergias, medicación, etc.)
    const [pac] = await this.db.select({ anamnesis: pacientes.anamnesis }).from(pacientes).where(eq(pacientes.id, dto.pacienteId));
    if (!pac) throw new NotFoundException('Paciente no encontrado');
    const an = pac.anamnesis as { basicaEn?: string; completadaEn?: string };
    if (!an.basicaEn && !an.completadaEn) {
      throw new HttpException('Antes de atender, completa la historia clínica básica del paciente', HttpStatus.PRECONDITION_REQUIRED);
    }

    let doctorId = u.id, sedeId = u.sedeId;
    // Sin cita indicada: si el paciente tiene hoy una cita con este doctor que aún no se atiende, la atención se une a esa
    if (!dto.citaId) {
      const { desde, hasta } = rangoDia(hoyLima());
      const deHoy = await this.db.select({ id: citas.id, inicio: citas.inicio }).from(citas)
        .leftJoin(atenciones, eq(atenciones.citaId, citas.id))
        .where(and(eq(citas.pacienteId, dto.pacienteId), eq(citas.doctorId, u.id), gte(citas.inicio, desde), lt(citas.inicio, hasta),
          inArray(citas.estado, ['pendiente', 'confirmada', 'en_consulta', 'reprogramar']), isNull(atenciones.id)));
      const cercana = deHoy.sort((x, y) => Math.abs(x.inicio.getTime() - Date.now()) - Math.abs(y.inicio.getTime() - Date.now()))[0];
      if (cercana) dto = { ...dto, citaId: cercana.id };
    }
    if (dto.citaId) {
      const [cita] = await this.db.select().from(citas).where(eq(citas.id, dto.citaId));
      if (!cita || cita.pacienteId !== dto.pacienteId) throw new BadRequestException('La cita no corresponde a este paciente');
      const [yaTiene] = await this.db.select({ id: atenciones.id }).from(atenciones).where(eq(atenciones.citaId, cita.id));
      if (yaTiene) return { id: yaTiene.id, existente: true };
      doctorId = cita.doctorId; sedeId = cita.sedeId;
    } else if (!u.esDoctor) {
      throw new ForbiddenException('Solo un doctor puede abrir una atención sin cita');
    }

    const [a] = await this.db.insert(atenciones).values({ pacienteId: dto.pacienteId, doctorId, sedeId, citaId: dto.citaId ?? null }).returning();
    // Copia del odontograma tal como llega el paciente (lo que quedó de la sesión anterior)
    await this.odontograma.guardarCopia(dto.pacienteId, 'inicio_sesion', a.id);
    if (dto.citaId) await this.db.update(citas).set({ estado: 'en_consulta' }).where(eq(citas.id, dto.citaId));
    return { id: a.id, existente: false };
  }

  // ───────── Detalle ─────────
  private async cargar(id: number) {
    const a = await this.db.query.atenciones.findFirst({
      where: eq(atenciones.id, id),
      with: {
        paciente: { columns: { id: true, hc: true, nombres: true, apellidos: true, dni: true, tipoDocumento: true, alergias: true, fechaNacimiento: true, telefono: true } },
        doctor: { columns: { id: true, nombre: true, color: true, especialidad: true } },
        sede: { columns: { id: true, nombre: true } },
        cita: { columns: { id: true, inicio: true, motivo: true } },
      },
    });
    if (!a) throw new NotFoundException('Atención no encontrada');
    return a;
  }

  async obtener(id: number) {
    const a = await this.cargar(id);
    const [delPlan, pagos, cambios, [copiaInicio], descuentosAt] = await Promise.all([
      this.db.select().from(tratamientos).where(eq(tratamientos.pacienteId, a.pacienteId)).orderBy(tratamientos.fase, tratamientos.id),
      this.db.query.movimientosCaja.findMany({ where: eq(movimientosCaja.atencionId, id), orderBy: movimientosCaja.fecha }),
      this.db.query.odontogramaHistorial.findMany({
        where: eq(odontogramaHistorial.atencionId, id), with: { usuario: { columns: { nombre: true } } }, orderBy: desc(odontogramaHistorial.fecha),
      }),
      this.db.select({ id: odontogramaInstantaneas.id }).from(odontogramaInstantaneas)
        .where(and(eq(odontogramaInstantaneas.atencionId, id), eq(odontogramaInstantaneas.tipo, 'inicio_sesion'))),
      this.db.select().from(descuentos).where(eq(descuentos.atencionId, id)),
    ]);
    const plan = delPlan.map((t) => ({ ...t, precio: dinero(t.precio) }));
    const pendientes = plan.filter((t) => t.estado !== 'completado');
    return {
      ...a,
      toca: await this.loQueToca(a.citaId, pendientes),
      realizados: plan.filter((t) => t.atencionId === id),
      pendientes: plan.filter((t) => t.estado !== 'completado'),
      pagos: pagos.map((p) => ({
        id: p.id, monto: dinero(p.monto), metodo: p.metodo, concepto: p.concepto, fecha: p.fecha,
        descuento: dinero(descuentosAt.find((d) => d.movimientoId === p.id)?.monto ?? 0),
      })),
      descuentoHoy: dinero(descuentosAt.reduce((s, d) => s + Number(d.monto), 0)),
      cambios: cambios.map((c) => ({ id: c.id, pieza: c.pieza, cambio: c.cambio, fecha: c.fecha, usuario: c.usuario.nombre })),
      cuenta: await this.cuenta(a.pacienteId),
      copiaInicioId: copiaInicio?.id ?? null,
    };
  }

  /**
   * Lo que toca hacer en esta sesión: lo agendado para esta cita; si se abrió sin cita, lo de la
   * cita del paciente más cercana a hoy; y si no hay citas, la siguiente sesión del plan.
   */
  private async loQueToca(citaId: number | null, pendientes: { id: number; citaId: number | null; sesion: number | null }[]) {
    if (citaId) {
      const ids = pendientes.filter((t) => t.citaId === citaId).map((t) => t.id);
      if (ids.length) return { origen: 'cita' as const, etiqueta: 'Agendado para esta cita', ids };
    }
    const idsCita = [...new Set(pendientes.map((t) => t.citaId).filter((x): x is number => !!x && x !== citaId))];
    if (idsCita.length) {
      const opciones = await this.db.select({ id: citas.id, inicio: citas.inicio }).from(citas)
        .where(and(inArray(citas.id, idsCita), inArray(citas.estado, ['pendiente', 'confirmada', 'en_consulta', 'reprogramar'])));
      const cercana = opciones.sort((x, y) => Math.abs(x.inicio.getTime() - Date.now()) - Math.abs(y.inicio.getTime() - Date.now()))[0];
      if (cercana) {
        const mismoDia = fDia.format(cercana.inicio) === fDia.format(new Date());
        return {
          origen: 'cita_cercana' as const,
          etiqueta: mismoDia ? `Agendado para hoy a las ${fHora.format(cercana.inicio)}` : `De su cita más cercana: ${fDia.format(cercana.inicio)}, ${fHora.format(cercana.inicio)}`,
          ids: pendientes.filter((t) => t.citaId === cercana.id).map((t) => t.id),
        };
      }
    }
    const sesiones = pendientes.map((t) => t.sesion).filter((s): s is number => s !== null);
    if (sesiones.length) {
      const n = Math.min(...sesiones);
      return { origen: 'sesion' as const, etiqueta: `Siguiente sesión del plan (sesión ${n})`, ids: pendientes.filter((t) => t.sesion === n).map((t) => t.id) };
    }
    return null;
  }

  private async abiertaClinica(id: number) {
    const a = await this.cargar(id);
    if (a.estado === 'cerrada') throw new ConflictException('La atención está cerrada');
    return a;
  }

  async guardarNota(id: number, dto: { nota?: string; indicaciones?: string }) {
    await this.abiertaClinica(id);
    await this.db.update(atenciones).set(dto).where(eq(atenciones.id, id));
    return this.obtener(id);
  }

  // ───────── Procedimientos ─────────
  /** Marca como realizado hoy un tratamiento que ya estaba en el plan. */
  async realizarDelPlan(id: number, tratamientoId: number, u: UsuarioSesion) {
    const a = await this.abiertaClinica(id);
    const [t] = await this.db.select().from(tratamientos).where(eq(tratamientos.id, tratamientoId));
    if (!t || t.pacienteId !== a.pacienteId) throw new NotFoundException('Ese tratamiento no está en el plan del paciente');
    if (t.estado === 'completado') throw new ConflictException('Ese tratamiento ya está realizado');
    await this.db.update(tratamientos).set({ estado: 'completado', atencionId: id, realizadoEn: new Date() }).where(eq(tratamientos.id, t.id));
    await this.aplicarEfecto(a.pacienteId, t.procedimientoId, t.pieza, t.caras, u.id, id);
    return this.obtener(id);
  }

  /** Procedimiento que no estaba en el plan: se agrega ya realizado. */
  async agregar(id: number, dto: { procedimientoId: number; pieza?: string | null; caras: Cara[]; precio?: number | null; descripcion?: string | null }, u: UsuarioSesion) {
    const a = await this.abiertaClinica(id);
    const [proc] = await this.db.select().from(procedimientos).where(eq(procedimientos.id, dto.procedimientoId));
    if (!proc) throw new NotFoundException('Procedimiento no encontrado');
    if (proc.efecto && proc.efecto !== 'restauracion' && !dto.pieza) throw new BadRequestException('Indica la pieza');
    const caras = dto.caras ?? [];
    const descripcion = dto.descripcion?.trim() || (caras.length ? `${proc.nombre} (${caras.map(nombreCara).join(', ')})` : proc.nombre);
    await this.db.insert(tratamientos).values({
      pacienteId: a.pacienteId, procedimientoId: proc.id, pieza: dto.pieza ?? null, caras, descripcion,
      precio: (dto.precio ?? Number(proc.precio)).toFixed(2), estado: 'completado', atencionId: id, realizadoEn: new Date(),
    });
    await this.aplicarEfecto(a.pacienteId, proc.id, dto.pieza ?? null, caras, u.id, id);
    return this.obtener(id);
  }

  /** Desmarca un procedimiento: vuelve al plan como pendiente. El odontograma no se revierte solo. */
  async deshacer(id: number, tratamientoId: number) {
    await this.abiertaClinica(id);
    const [t] = await this.db.update(tratamientos).set({ estado: 'pendiente', atencionId: null, realizadoEn: null })
      .where(and(eq(tratamientos.id, tratamientoId), eq(tratamientos.atencionId, id))).returning();
    if (!t) throw new NotFoundException('Ese procedimiento no es de esta atención');
    return this.obtener(id);
  }

  /** Cambia el odontograma según lo que hace el procedimiento (rojo → azul). */
  private async aplicarEfecto(pacienteId: number, procedimientoId: number | null, piezaTexto: string | null, caras: Cara[], usuarioId: number, atencionId: number) {
    if (!procedimientoId) return;
    const [proc] = await this.db.select({ efecto: procedimientos.efecto }).from(procedimientos).where(eq(procedimientos.id, procedimientoId));
    const efecto: EfectoProcedimiento | null = proc?.efecto ?? null;
    const pieza = Number(piezaTexto);
    if (!efecto || !piezaValida(pieza)) return;

    if (efecto === 'protesis') {
      const puente = (await this.odontograma.protesis(pacienteId)).find((p) => tramo(p.inicio, p.fin)?.includes(pieza));
      if (puente && puente.estado === 'malo') await this.odontograma.cambiarEstadoProtesis(pacienteId, puente.id, 'bueno', usuarioId, atencionId);
      return;
    }
    const actual = (await this.odontograma.obtener(pacienteId)).find((p) => p.pieza === pieza);
    const nueva = { caras: { ...(actual?.caras ?? {}) }, estado: actual?.estado ?? null, nota: actual?.nota ?? null };
    switch (efecto) {
      case 'restauracion': {
        // Las caras indicadas; si no se indicaron, todas las que tenían caries
        const objetivo = caras.length ? caras : (Object.keys(nueva.caras) as Cara[]).filter((c) => nueva.caras[c] === 'caries');
        objetivo.forEach((c) => { nueva.caras[c] = 'restauracion'; });
        break;
      }
      case 'exodoncia': nueva.estado = 'ausente'; nueva.caras = {}; break;
      case 'endodoncia': nueva.estado = 'endodoncia'; break;
      case 'corona': nueva.estado = 'corona'; break;
      case 'implante': nueva.estado = 'implante'; nueva.caras = {}; break;
    }
    await this.odontograma.guardarPieza(pacienteId, pieza, nueva, usuarioId, atencionId);
  }

  // ───────── Cobro ─────────
  /** Pago de lo hecho hoy, de una cuota, de toda la deuda o abono: el monto lo decide quien cobra. */
  async pagar(id: number, dto: PagoDto, u: UsuarioSesion) {
    const a = await this.cargar(id); // se puede cobrar aunque la atención ya esté cerrada
    await this.cuentas.pagar(a.pacienteId, dto, {
      sedeId: a.sedeId, doctorId: a.doctorId, atencionId: id, conceptoPorDefecto: `Atención del ${fFecha.format(a.inicio)}`,
    }, u);
    return this.obtener(id);
  }

  // ───────── Cerrar ─────────
  async cerrar(id: number, u: UsuarioSesion) {
    const a = await this.abiertaClinica(id);
    const hechos = await this.db.select({ descripcion: tratamientos.descripcion, pieza: tratamientos.pieza })
      .from(tratamientos).where(eq(tratamientos.atencionId, id));
    if (!a.nota.trim() && !hechos.length) {
      throw new BadRequestException('Escribe la nota de evolución o registra al menos un procedimiento antes de cerrar');
    }

    // La atención queda en las notas de evolución de la historia clínica
    const lineas = [
      a.nota.trim(),
      hechos.length ? `Procedimientos: ${hechos.map((h) => (h.pieza ? `${h.descripcion} (pieza ${h.pieza})` : h.descripcion)).join('; ')}.` : '',
      a.indicaciones.trim() ? `Indicaciones: ${a.indicaciones.trim()}` : '',
    ].filter(Boolean);
    const piezas = [...new Set(hechos.map((h) => h.pieza).filter((p): p is string => !!p))].join(', ');
    await this.db.insert(evoluciones).values({ pacienteId: a.pacienteId, doctorId: a.doctorId, pieza: piezas || null, descripcion: lineas.join('\n'), atencionId: id });

    await this.db.update(atenciones).set({ estado: 'cerrada', fin: new Date() }).where(eq(atenciones.id, id));
    if (a.citaId) await this.db.update(citas).set({ estado: 'atendida' }).where(eq(citas.id, a.citaId));

    // Copias del odontograma: la de cierre de esta sesión y, si es la primera, la inicial (se conserva siempre)
    await this.odontograma.guardarCopia(a.pacienteId, 'cierre_sesion', id);
    if (!(await this.odontograma.tieneInicial(a.pacienteId))) await this.odontograma.guardarCopia(a.pacienteId, 'inicial', id);
    return this.obtener(id);
  }

  catalogo() {
    return this.db.select().from(procedimientos).where(eq(procedimientos.activo, true)).orderBy(procedimientos.nombre)
      .then((l) => l.map((p) => ({ ...p, precio: dinero(p.precio) })));
  }

  /** Atención vinculada a cada cita (para los botones de la agenda). */
  async porCitas(ids: number[]) {
    if (!ids.length) return new Map<number, { id: number; estado: string }>();
    const filas = await this.db.select({ id: atenciones.id, citaId: atenciones.citaId, estado: atenciones.estado })
      .from(atenciones).where(inArray(atenciones.citaId, ids));
    return new Map(filas.map((f) => [f.citaId!, { id: f.id, estado: f.estado }]));
  }
}

function nombreCara(c: Cara): string {
  return { v: 'vestibular', l: 'lingual/palatina', m: 'mesial', d: 'distal', o: 'oclusal' }[c];
}
