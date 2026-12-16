import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { desc, eq, ilike, or, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { pacientes, usuarios } from '../db/schema';
import { hoyLima } from '../common/fechas';

export interface PacienteDto {
  nombres: string; apellidos: string; dni: string | null; tipoDocumento?: 'DNI' | 'CE' | 'PASAPORTE' | 'NINGUNO'; dniVerificado?: boolean;
  fuente?: string | null;
  fechaNacimiento?: string | null; sexo?: string | null; telefono?: string | null;
  email?: string | null; direccion?: string | null; alergias?: string | null;
  anamnesis?: Record<string, unknown>;
}

export type Segmento = 'todos' | 'deuda' | 'tratamiento' | 'sin_cita' | 'inactivos' | 'cumple' | 'nuevos';
export type OrdenPanel = 'nombre' | 'ultima' | 'proxima' | 'saldo' | 'avance' | 'creado' | 'edad';
export interface FiltrosPanel {
  q?: string; segmento?: Segmento; doctorId?: number; sexo?: string; edadMin?: number; edadMax?: number;
  tratamiento?: string; consentimiento?: boolean; orden?: OrdenPanel; dir?: 'asc' | 'desc'; pagina?: number; todos?: boolean;
}

/** Fila del resumen de cada paciente que sale de la base de datos. */
interface FilaResumen {
  id: number; hc: string; nombres: string; apellidos: string; dni: string | null; dni_verificado: boolean;
  telefono: string | null; fecha_nacimiento: string | null; sexo: string | null; alergias: string | null; creado_en: Date;
  plan: string | null; realizado: string | null; hechos: number; pendientes: number; pagado: string | null;
  dplan: string | null; dcobro: string | null; ultima: Date | null; ultima_doctor: number | null; visitas: number;
  cita_id: number | null; cita_inicio: Date | null; cita_doctor: number | null; consentimientos: number; doctores: number[] | null;
}

const SEIS_MESES = 182 * 86_400_000;
const POR_PAGINA = 40;
const redondear = (n: number) => Math.round(n * 100) / 100;
function edadDe(fecha: string | null, hoy: string) {
  if (!fecha) return null;
  const [a, m, d] = fecha.split('-').map(Number);
  const [ha, hm, hd] = hoy.split('-').map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

@Injectable()
export class PacientesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  listar(q?: string) {
    const texto = q?.trim();
    return this.db
      .select({
        id: pacientes.id, hc: pacientes.hc, nombres: pacientes.nombres, apellidos: pacientes.apellidos,
        dni: pacientes.dni, tipoDocumento: pacientes.tipoDocumento, dniVerificado: pacientes.dniVerificado, telefono: pacientes.telefono,
        fechaNacimiento: pacientes.fechaNacimiento, alergias: pacientes.alergias,
      })
      .from(pacientes)
      .where(texto
        ? or(
            ilike(sql`${pacientes.nombres} || ' ' || ${pacientes.apellidos}`, `%${texto}%`),
            ilike(pacientes.dni, `${texto}%`),
            ilike(pacientes.hc, `%${texto}%`),
          )
        : undefined)
      .orderBy(desc(pacientes.id))
      .limit(50);
  }

  async obtener(id: number) {
    const [p] = await this.db.select().from(pacientes).where(eq(pacientes.id, id));
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return p;
  }

  async crear(dto: PacienteDto) {
    if (dto.dni) await this.documentoLibre(dto.dni);

    return this.db.transaction(async (tx) => {
      // El número de historia clínica se deriva del id, por eso se asigna en dos pasos
      const [nuevo] = await tx.insert(pacientes).values({ ...dto, hc: `tmp-${randomUUID()}` }).returning();
      const hc = `HC-${String(nuevo.id).padStart(6, '0')}`;
      const [final] = await tx.update(pacientes).set({ hc }).where(eq(pacientes.id, nuevo.id)).returning();
      return final;
    });
  }

  /** El número de documento no se puede repetir (sea DNI, carné o pasaporte). */
  private async documentoLibre(dni: string, excepto?: number) {
    const [existe] = await this.db.select({ id: pacientes.id, nombres: pacientes.nombres, apellidos: pacientes.apellidos })
      .from(pacientes).where(eq(pacientes.dni, dni));
    if (existe && existe.id !== excepto) throw new ConflictException(`Ya existe un paciente con ese documento: ${existe.nombres} ${existe.apellidos}`);
  }

  async actualizar(id: number, dto: Partial<PacienteDto>) {
    if (dto.dni) await this.documentoLibre(dto.dni, id);
    const [p] = await this.db.update(pacientes).set(dto).where(eq(pacientes.id, id)).returning();
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return p;
  }

  /**
   * Panel de pacientes: cada paciente con su última visita, próxima cita, avance del tratamiento y saldo,
   * más los conteos de cada pestaña rápida. Se calcula todo al vuelo con una sola consulta.
   */
  async panel(f: FiltrosPanel) {
    const [{ rows }, docs] = await Promise.all([
      this.db.execute<FilaResumen & Record<string, unknown>>(sql`
        with t as (
          select paciente_id, sum(precio) plan, sum(precio) filter (where estado = 'completado') realizado,
                 count(*) filter (where estado = 'completado')::int hechos, count(*) filter (where estado <> 'completado')::int pendientes
          from tratamientos group by paciente_id),
        p as (select paciente_id, sum(monto) pagado from movimientos_caja where tipo = 'ingreso' and paciente_id is not null group by paciente_id),
        d as (select paciente_id, sum(monto) filter (where alcance = 'plan') dplan, sum(monto) filter (where alcance = 'cobro') dcobro
              from descuentos group by paciente_id),
        -- Cada vez que vino: una atención, una cita atendida o un tratamiento realizado
        v as (select paciente_id, inicio fecha, doctor_id from atenciones
              union all select paciente_id, inicio, doctor_id from citas where estado = 'atendida'
              union all select paciente_id, realizado_en, null from tratamientos where realizado_en is not null),
        a as (select paciente_id, max(fecha) ultima, count(distinct (fecha at time zone 'America/Lima')::date)::int visitas,
                     (array_agg(doctor_id order by fecha desc) filter (where doctor_id is not null))[1] ultima_doctor
              from v group by paciente_id),
        c as (select distinct on (paciente_id) paciente_id, id cita_id, inicio cita_inicio, doctor_id cita_doctor from citas
              where inicio > now() and estado in ('pendiente', 'confirmada', 'reprogramar') order by paciente_id, inicio),
        cs as (select paciente_id, count(*)::int consentimientos from consentimientos
               where firmado_en is null and revocado_en is null group by paciente_id),
        dr as (select paciente_id, array_agg(distinct doctor_id) doctores from (
                 select paciente_id, doctor_id from citas union select paciente_id, doctor_id from atenciones) x group by paciente_id)
        select pa.id, pa.hc, pa.nombres, pa.apellidos, pa.dni, pa.dni_verificado, pa.telefono, pa.fecha_nacimiento::text fecha_nacimiento,
               pa.sexo, pa.alergias, pa.creado_en, t.plan, t.realizado, coalesce(t.hechos, 0) hechos, coalesce(t.pendientes, 0) pendientes,
               p.pagado, d.dplan, d.dcobro, a.ultima, a.ultima_doctor, coalesce(a.visitas, 0) visitas,
               c.cita_id, c.cita_inicio, c.cita_doctor, coalesce(cs.consentimientos, 0) consentimientos, dr.doctores
        from pacientes pa
        left join t on t.paciente_id = pa.id left join p on p.paciente_id = pa.id left join d on d.paciente_id = pa.id
        left join a on a.paciente_id = pa.id left join c on c.paciente_id = pa.id
        left join cs on cs.paciente_id = pa.id left join dr on dr.paciente_id = pa.id`),
      this.db.select({ id: usuarios.id, nombre: usuarios.nombre, color: usuarios.color }).from(usuarios).where(eq(usuarios.esDoctor, true)),
    ]);
    const doctor = new Map(docs.map((x) => [x.id, x]));
    const hoy = hoyLima();
    const ahora = Date.now();
    const mes = hoy.slice(5, 7);

    // Con el mismo cálculo que la cuenta del paciente
    const todos = rows.map((r) => {
      const plan = Number(r.plan ?? 0), realizado = Number(r.realizado ?? 0);
      const dplan = Number(r.dplan ?? 0), dcobro = Number(r.dcobro ?? 0), pagado = Number(r.pagado ?? 0);
      const saldo = redondear(realizado - (plan > 0 ? (dplan * realizado) / plan : 0) - dcobro - pagado);
      const ultima = r.ultima ? new Date(r.ultima) : null;
      const docId = r.ultima_doctor ?? r.cita_doctor;
      return {
        id: r.id, hc: r.hc, nombres: r.nombres, apellidos: r.apellidos, dni: r.dni, dniVerificado: r.dni_verificado,
        telefono: r.telefono, fechaNacimiento: r.fecha_nacimiento, sexo: r.sexo, alergias: r.alergias,
        creadoEn: new Date(r.creado_en).toISOString(), edad: edadDe(r.fecha_nacimiento, hoy),
        ultimaVisita: ultima?.toISOString() ?? null, visitas: r.visitas,
        proximaCita: r.cita_id ? { id: r.cita_id, inicio: new Date(r.cita_inicio!).toISOString(), doctor: doctor.get(r.cita_doctor!)?.nombre ?? '' } : null,
        doctor: docId ? doctor.get(docId) ?? null : null, doctores: r.doctores ?? [],
        tratamientos: { hechos: r.hechos, pendientes: r.pendientes, total: r.hechos + r.pendientes },
        totalPlan: redondear(plan - dplan), saldo, consentimientosPendientes: r.consentimientos,
        // Para las pestañas rápidas
        _inactivo: !!ultima && ahora - ultima.getTime() > SEIS_MESES,
        _cumple: !!r.fecha_nacimiento && r.fecha_nacimiento.slice(5, 7) === mes,
        _nuevo: new Date(new Date(r.creado_en).getTime() - 5 * 3600_000).toISOString().slice(0, 7) === hoy.slice(0, 7),
      };
    });
    type Fila = (typeof todos)[number];
    const enSegmento: Record<Segmento, (p: Fila) => boolean> = {
      todos: () => true,
      deuda: (p) => p.saldo > 0.5,
      tratamiento: (p) => p.tratamientos.pendientes > 0,
      sin_cita: (p) => p.tratamientos.pendientes > 0 && !p.proximaCita,
      inactivos: (p) => p._inactivo,
      cumple: (p) => p._cumple,
      nuevos: (p) => p._nuevo,
    };

    // Filtros que no son pestañas (se aplican antes de contar, para que los números cuadren)
    let base = todos;
    const texto = f.q?.trim().toLowerCase();
    if (texto) {
      const digitos = texto.replace(/\D/g, '');
      base = base.filter((p) => `${p.nombres} ${p.apellidos}`.toLowerCase().includes(texto) || p.hc.toLowerCase().includes(texto)
        || (digitos.length >= 3 && ((p.dni ?? '').startsWith(digitos) || (p.telefono ?? '').replace(/\D/g, '').includes(digitos))));
    }
    if (f.doctorId) base = base.filter((p) => p.doctores.includes(f.doctorId!));
    if (f.sexo) base = base.filter((p) => (p.sexo ?? '').toUpperCase().startsWith(f.sexo!.toUpperCase()));
    if (f.edadMin != null) base = base.filter((p) => p.edad != null && p.edad >= f.edadMin!);
    if (f.edadMax != null) base = base.filter((p) => p.edad != null && p.edad <= f.edadMax!);
    if (f.consentimiento) base = base.filter((p) => p.consentimientosPendientes > 0);
    if (f.tratamiento?.trim()) {
      const { rows: ids } = await this.db.execute<{ paciente_id: number }>(sql`
        select distinct paciente_id from tratamientos where descripcion ilike ${'%' + f.tratamiento.trim() + '%'}`);
      const con = new Set(ids.map((x) => x.paciente_id));
      base = base.filter((p) => con.has(p.id));
    }

    const conteos = Object.fromEntries(
      (Object.keys(enSegmento) as Segmento[]).map((k) => [k, base.filter(enSegmento[k]).length]),
    ) as Record<Segmento, number>;
    const lista = base.filter(enSegmento[f.segmento ?? 'todos']);

    const signo = f.dir === 'asc' ? 1 : -1;
    const avance = (p: Fila) => (p.tratamientos.total ? p.tratamientos.hechos / p.tratamientos.total : -1);
    const nulosAlFinal = (a: string | number | null, b: string | number | null) =>
      a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : (a < b ? -1 : a > b ? 1 : 0) * signo;
    const comparar: Record<OrdenPanel, (a: Fila, b: Fila) => number> = {
      nombre: (a, b) => `${a.apellidos} ${a.nombres}`.localeCompare(`${b.apellidos} ${b.nombres}`, 'es') * signo,
      ultima: (a, b) => nulosAlFinal(a.ultimaVisita, b.ultimaVisita),
      proxima: (a, b) => nulosAlFinal(a.proximaCita?.inicio ?? null, b.proximaCita?.inicio ?? null),
      saldo: (a, b) => (a.saldo - b.saldo) * signo,
      avance: (a, b) => (avance(a) - avance(b)) * signo,
      creado: (a, b) => a.creadoEn.localeCompare(b.creadoEn) * signo,
      edad: (a, b) => nulosAlFinal(a.edad, b.edad),
    };
    lista.sort((a, b) => comparar[f.orden ?? 'creado'](a, b) || b.id - a.id);

    const pagina = Math.max(1, f.pagina ?? 1);
    const filas = (f.todos ? lista : lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA))
      .map(({ _inactivo, _cumple, _nuevo, doctores, ...p }) => p);
    const resumen = {
      deuda: redondear(base.filter((p) => p.saldo > 0.5).reduce((s, p) => s + p.saldo, 0)),
      conCitaProxima: base.filter((p) => p.proximaCita).length,
    };
    return { total: lista.length, pagina, porPagina: POR_PAGINA, conteos, resumen, filas, doctores: docs };
  }
}
