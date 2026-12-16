import { Inject, Injectable } from '@nestjs/common';
import { sql, SQL } from 'drizzle-orm';
import { rangoDia } from '../common/fechas';
import { CuentaService } from '../cuenta/cuenta.service';
import { DB, Db } from '../db/db.module';
import { PacientesService } from '../pacientes/pacientes.service';

const n = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const DIA = 86_400_000;

/**
 * Reportes de la clínica. Todo sale de lo que el sistema ya guarda (caja, atenciones,
 * tratamientos y citas), calculado al vuelo para el periodo, la sede y el doctor elegidos.
 */
@Injectable()
export class ReportesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly pacientes: PacientesService,
    private readonly cuentas: CuentaService,
  ) {}

  private async filas<T>(consulta: SQL) {
    const { rows } = await this.db.execute(consulta);
    return rows as T[];
  }

  async general(desdeDia: string, hastaDia: string, sedeId: number, doctorId: number | null) {
    const desde = rangoDia(desdeDia).desde, hasta = rangoDia(hastaDia).hasta;
    const largo = hasta.getTime() - desde.getTime();
    const antes = new Date(desde.getTime() - largo);
    // Hasta dos meses se agrupa por día; más largo, por mes
    const porDia = largo <= 62 * DIA;
    const formato = porDia ? 'YYYY-MM-DD' : 'YYYY-MM';
    const local = (col: SQL) => sql`to_char(${col} at time zone 'America/Lima', ${sql.raw(`'${formato}'`)})`;
    const docCaja = doctorId ? sql`and m.doctor_id = ${doctorId}` : sql``;
    const docAt = doctorId ? sql`and a.doctor_id = ${doctorId}` : sql``;
    const docCita = doctorId ? sql`and c.doctor_id = ${doctorId}` : sql``;

    const [
      caja, anterior, serieCaja, metodos, doctores, atenciones,
      hechos, presupuesto, nuevos, frecuencia, edades, citasEstado, citasDia, citasHora, citasDoctor, abandonados, fuentes,
    ] = await Promise.all([
      this.filas<{ ingresos: string; egresos: string; pagos: number; pacientes: number }>(sql`
        select coalesce(sum(monto) filter (where tipo = 'ingreso'), 0) ingresos, coalesce(sum(monto) filter (where tipo = 'egreso'), 0) egresos,
               count(*) filter (where tipo = 'ingreso')::int pagos, count(distinct paciente_id) filter (where tipo = 'ingreso')::int pacientes
        from movimientos_caja m where m.sede_id = ${sedeId} and m.fecha >= ${desde} and m.fecha < ${hasta} ${docCaja}`),
      this.filas<{ ingresos: string }>(sql`
        select coalesce(sum(monto), 0) ingresos from movimientos_caja m
        where m.tipo = 'ingreso' and m.sede_id = ${sedeId} and m.fecha >= ${antes} and m.fecha < ${desde} ${docCaja}`),
      this.filas<{ periodo: string; ingresos: string; egresos: string }>(sql`
        select ${local(sql`m.fecha`)} periodo, coalesce(sum(monto) filter (where tipo = 'ingreso'), 0) ingresos,
               coalesce(sum(monto) filter (where tipo = 'egreso'), 0) egresos
        from movimientos_caja m where m.sede_id = ${sedeId} and m.fecha >= ${desde} and m.fecha < ${hasta} ${docCaja}
        group by 1 order by 1`),
      this.filas<{ metodo: string; total: string; pagos: number }>(sql`
        select metodo, sum(monto) total, count(*)::int pagos from movimientos_caja m
        where m.tipo = 'ingreso' and m.sede_id = ${sedeId} and m.fecha >= ${desde} and m.fecha < ${hasta} ${docCaja}
        group by 1 order by 2 desc`),
      this.filas<{ id: number | null; nombre: string | null; color: string | null; total: string; pagos: number }>(sql`
        select u.id, u.nombre, u.color, sum(m.monto) total, count(*)::int pagos from movimientos_caja m
        left join usuarios u on u.id = m.doctor_id
        where m.tipo = 'ingreso' and m.sede_id = ${sedeId} and m.fecha >= ${desde} and m.fecha < ${hasta} ${docCaja}
        group by 1, 2, 3 order by 4 desc`),
      this.filas<{ total: number; pacientes: number }>(sql`
        select count(*)::int total, count(distinct paciente_id)::int pacientes from atenciones a
        where a.sede_id = ${sedeId} and a.inicio >= ${desde} and a.inicio < ${hasta} ${docAt}`),
      // Tratamientos realizados en el periodo, agrupados por procedimiento del catálogo (o por su nombre si se escribió a mano)
      this.filas<{ nombre: string; categoria: string; veces: number; monto: string; pacientes: number }>(sql`
        select min(coalesce(pr.nombre, t.descripcion)) nombre, coalesce(max(pr.categoria), 'Otros') categoria, count(*)::int veces,
               sum(t.precio) monto, count(distinct t.paciente_id)::int pacientes
        from tratamientos t left join atenciones a on a.id = t.atencion_id left join procedimientos pr on pr.id = t.procedimiento_id
        where t.estado = 'completado' and t.realizado_en >= ${desde} and t.realizado_en < ${hasta}
          and (a.id is null or a.sede_id = ${sedeId}) ${docAt}
        group by lower(trim(coalesce(pr.nombre, t.descripcion))) order by 3 desc, 4 desc`),
      // De lo que se presupuestó en el periodo, cuánto ya se hizo
      this.filas<{ items: number; monto: string; hechos: number; montoHecho: string; pacientes: number }>(sql`
        select count(*)::int items, coalesce(sum(precio), 0) monto, count(*) filter (where estado = 'completado')::int hechos,
               coalesce(sum(precio) filter (where estado = 'completado'), 0) "montoHecho", count(distinct paciente_id)::int pacientes
        from tratamientos t where t.creado_en >= ${desde} and t.creado_en < ${hasta}
          ${doctorId ? sql`and exists (select 1 from atenciones a where a.paciente_id = t.paciente_id and a.doctor_id = ${doctorId})` : sql``}`),
      this.filas<{ periodo: string; nuevos: number }>(sql`
        select ${local(sql`p.creado_en`)} periodo, count(*)::int nuevos from pacientes p
        where p.creado_en >= ${desde} and p.creado_en < ${hasta}
          ${doctorId ? sql`and exists (select 1 from citas c where c.paciente_id = p.id and c.doctor_id = ${doctorId})` : sql``}
        group by 1 order by 1`),
      // Cuántas veces vino cada paciente atendido en el periodo, y si ya había venido antes
      this.filas<{ visitas: number; antes: boolean }>(sql`
        select count(*)::int visitas,
               exists (select 1 from atenciones b where b.paciente_id = a.paciente_id and b.inicio < ${desde}) antes
        from atenciones a where a.sede_id = ${sedeId} and a.inicio >= ${desde} and a.inicio < ${hasta} ${docAt}
        group by a.paciente_id`),
      this.filas<{ fecha: string | null; sexo: string | null }>(sql`
        select p.fecha_nacimiento::text fecha, p.sexo from pacientes p
        where exists (select 1 from atenciones a where a.paciente_id = p.id and a.sede_id = ${sedeId}
                        and a.inicio >= ${desde} and a.inicio < ${hasta} ${docAt})`),
      this.filas<{ estado: string; total: number }>(sql`
        select estado, count(*)::int total from citas c
        where c.sede_id = ${sedeId} and c.inicio >= ${desde} and c.inicio < ${hasta} ${docCita} group by 1`),
      this.filas<{ dia: number; total: number }>(sql`
        select extract(isodow from c.inicio at time zone 'America/Lima')::int dia, count(*)::int total from citas c
        where c.sede_id = ${sedeId} and c.inicio >= ${desde} and c.inicio < ${hasta} and c.estado <> 'cancelada' ${docCita} group by 1`),
      this.filas<{ hora: number; total: number }>(sql`
        select extract(hour from c.inicio at time zone 'America/Lima')::int hora, count(*)::int total from citas c
        where c.sede_id = ${sedeId} and c.inicio >= ${desde} and c.inicio < ${hasta} and c.estado <> 'cancelada' ${docCita} group by 1`),
      this.filas<{ id: number; nombre: string; color: string; citas: number; atendidas: number; faltas: number; minutos: number }>(sql`
        select u.id, u.nombre, u.color, count(*)::int citas, count(*) filter (where c.estado = 'atendida')::int atendidas,
               count(*) filter (where c.estado = 'no_asistio')::int faltas,
               coalesce(sum(extract(epoch from c.fin - c.inicio) / 60) filter (where c.estado <> 'cancelada'), 0)::int minutos
        from citas c join usuarios u on u.id = c.doctor_id
        where c.sede_id = ${sedeId} and c.inicio >= ${desde} and c.inicio < ${hasta} ${docCita}
        group by 1, 2, 3 order by 5 desc`),
      // Planes que quedaron a medias: con tratamientos pendientes, sin cita y sin venir hace 3 meses
      this.filas<{ pacientes: number; monto: string }>(sql`
        select count(distinct t.paciente_id)::int pacientes, coalesce(sum(t.precio), 0) monto from tratamientos t
        where t.estado <> 'completado'
          and not exists (select 1 from citas c where c.paciente_id = t.paciente_id and c.inicio > now()
                            and c.estado in ('pendiente', 'confirmada', 'reprogramar'))
          and not exists (select 1 from atenciones a where a.paciente_id = t.paciente_id and a.inicio > now() - interval '90 days')
          and exists (select 1 from atenciones a where a.paciente_id = t.paciente_id ${docAt})`),
      // Cómo conocieron la clínica los pacientes nuevos del periodo
      this.filas<{ fuente: string | null; pacientes: number }>(sql`
        select p.fuente, count(*)::int pacientes from pacientes p
        where p.creado_en >= ${desde} and p.creado_en < ${hasta}
          ${doctorId ? sql`and exists (select 1 from citas c where c.paciente_id = p.id and c.doctor_id = ${doctorId})` : sql``}
        group by 1 order by 2 desc`),
    ]);

    // Serie completa (también los días o meses sin movimientos, para que el gráfico no salte)
    const periodos: string[] = [];
    if (porDia) {
      for (let t = desde.getTime(); t < hasta.getTime(); t += DIA) periodos.push(new Date(t).toISOString().slice(0, 10));
    } else {
      let [a, m] = desdeDia.split('-').map(Number);
      const fin = hastaDia.slice(0, 7);
      for (;;) {
        const p = `${a}-${String(m).padStart(2, '0')}`;
        periodos.push(p);
        if (p >= fin) break;
        m++; if (m > 12) { m = 1; a++; }
      }
    }
    const caja1 = new Map(serieCaja.map((r) => [r.periodo, r]));
    const nuevos1 = new Map(nuevos.map((r) => [r.periodo, r.nuevos]));
    const serie = periodos.map((p) => ({
      periodo: p, ingresos: n(caja1.get(p)?.ingresos), egresos: n(caja1.get(p)?.egresos), nuevos: nuevos1.get(p) ?? 0,
    }));

    const [c] = caja;
    const ingresos = n(c.ingresos), egresos = n(c.egresos), previo = n(anterior[0].ingresos);
    const [at] = atenciones;
    const [pr] = presupuesto;

    // Frecuencia de visitas por paciente
    const grupos = [
      { etiqueta: '1 vez', min: 1, max: 1 }, { etiqueta: '2 veces', min: 2, max: 2 },
      { etiqueta: '3 a 5', min: 3, max: 5 }, { etiqueta: '6 o más', min: 6, max: Infinity },
    ].map((g) => ({ etiqueta: g.etiqueta, pacientes: frecuencia.filter((f) => f.visitas >= g.min && f.visitas <= g.max).length }));

    const hoy = hastaDia;
    const edad = (f: string) => {
      const [a, m, d] = f.split('-').map(Number), [ha, hm, hd] = hoy.split('-').map(Number);
      return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
    };
    const rangos = [
      { etiqueta: 'Niños (0–11)', min: 0, max: 11 }, { etiqueta: 'Adolescentes (12–17)', min: 12, max: 17 },
      { etiqueta: '18–29', min: 18, max: 29 }, { etiqueta: '30–44', min: 30, max: 44 },
      { etiqueta: '45–59', min: 45, max: 59 }, { etiqueta: '60 o más', min: 60, max: 200 },
    ];
    const conEdad = edades.filter((e) => e.fecha).map((e) => edad(e.fecha!));
    const sexo = (s: string | null) => (s ?? '').trim().toUpperCase()[0];

    const estados = Object.fromEntries(citasEstado.map((e) => [e.estado, e.total]));
    const totalCitas = citasEstado.reduce((s, e) => s + e.total, 0);
    const diaMap = new Map(citasDia.map((d) => [d.dia, d.total]));
    const horaMap = new Map(citasHora.map((h) => [h.hora, h.total]));
    const horas = citasHora.map((h) => h.hora);
    const desdeHora = Math.min(8, ...horas), hastaHora = Math.max(19, ...horas);

    return {
      desde: desdeDia, hasta: hastaDia, agrupado: porDia ? 'dia' : 'mes',
      ingresos: {
        total: ingresos, anterior: previo,
        variacion: previo > 0 ? Math.round(((ingresos - previo) / previo) * 100) : null,
        egresos: doctorId ? null : egresos, neto: doctorId ? null : n(ingresos - egresos),
        pagos: c.pagos, pacientesQuePagaron: c.pacientes,
        /** Lo que deja en promedio cada paciente que pagó en el periodo. */
        ticketPromedio: c.pacientes ? n(ingresos / c.pacientes) : null,
        serie,
        porMetodo: metodos.map((m) => ({ metodo: m.metodo, total: n(m.total), pagos: m.pagos })),
        porDoctor: doctores.map((d) => ({ id: d.id, nombre: d.nombre ?? 'Sin doctor', color: d.color ?? '#94A3B8', total: n(d.total), pagos: d.pagos })),
      },
      tratamientos: {
        realizados: hechos.reduce((s, h) => s + h.veces, 0),
        monto: n(hechos.reduce((s, h) => s + Number(h.monto), 0)),
        ranking: hechos.slice(0, 15).map((h) => ({ ...h, monto: n(h.monto) })),
        porCategoria: Object.values(hechos.reduce<Record<string, { categoria: string; veces: number; monto: number }>>((acc, h) => {
          const k = h.categoria;
          acc[k] ??= { categoria: k, veces: 0, monto: 0 };
          acc[k].veces += h.veces; acc[k].monto = n(acc[k].monto + Number(h.monto));
          return acc;
        }, {})).sort((a, b) => b.monto - a.monto),
        presupuestado: { items: pr.items, monto: n(pr.monto), hechos: pr.hechos, montoHecho: n(pr.montoHecho), pacientes: pr.pacientes },
        abandonados: { pacientes: abandonados[0].pacientes, monto: n(abandonados[0].monto) },
      },
      pacientes: {
        atendidos: at.pacientes, atenciones: at.total,
        nuevos: nuevos.reduce((s, x) => s + x.nuevos, 0),
        primeraVez: frecuencia.filter((f) => !f.antes).length,
        regresaron: frecuencia.filter((f) => f.antes).length,
        promedioVisitas: frecuencia.length ? Math.round((at.total / frecuencia.length) * 10) / 10 : 0,
        frecuencia: grupos,
        edades: rangos.map((r) => ({ etiqueta: r.etiqueta, pacientes: conEdad.filter((e) => e >= r.min && e <= r.max).length })),
        sinEdad: edades.length - conEdad.length,
        fuentes: fuentes.map((f) => ({ fuente: f.fuente ?? 'Sin dato', pacientes: f.pacientes })),
        sexo: {
          femenino: edades.filter((e) => sexo(e.sexo) === 'F').length,
          masculino: edades.filter((e) => sexo(e.sexo) === 'M').length,
          otro: edades.filter((e) => !['F', 'M'].includes(sexo(e.sexo))).length,
        },
      },
      agenda: {
        total: totalCitas, estados,
        asistencia: (estados.atendida ?? 0) + (estados.no_asistio ?? 0)
          ? Math.round(((estados.atendida ?? 0) / ((estados.atendida ?? 0) + (estados.no_asistio ?? 0))) * 100) : null,
        porDia: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dia: d, total: diaMap.get(d) ?? 0 })),
        porHora: Array.from({ length: hastaHora - desdeHora + 1 }, (_, i) => ({ hora: desdeHora + i, total: horaMap.get(desdeHora + i) ?? 0 })),
        porDoctor: citasDoctor.map((d) => ({ ...d, horas: Math.round((d.minutos / 60) * 10) / 10 })),
      },
    };
  }

  /** Pacientes con deuda: cuánto, desde cuándo (los pagos cubren primero lo más antiguo) y su próxima cita. */
  async porCobrar() {
    const { filas } = await this.pacientes.panel({ segmento: 'deuda', todos: true, orden: 'saldo', dir: 'desc' });
    const lista = filas.slice(0, 300);
    const detalle = await Promise.all(lista.map((p) => this.cuentas.estadoCuenta(p.id)));
    const ahora = Date.now();
    const deudores = lista.map((p, i) => {
      const d = detalle[i];
      const dias = d.debeDesde ? Math.floor((ahora - Date.parse(d.debeDesde)) / DIA) : 0;
      return {
        id: p.id, hc: p.hc, nombres: p.nombres, apellidos: p.apellidos, telefono: p.telefono,
        saldo: p.saldo, debeDesde: d.debeDesde, dias, cargosSinPagar: d.cargosSinPagar,
        proximaCita: p.proximaCita, doctor: p.doctor, ultimaVisita: p.ultimaVisita,
        cuotaVencida: d.cuenta.proximaCuota?.vencida ? d.cuenta.proximaCuota : null,
      };
    });
    const tramos = [
      { clave: 'reciente', etiqueta: 'Menos de 30 días', min: 0, max: 29 },
      { clave: '30', etiqueta: '30 a 59 días', min: 30, max: 59 },
      { clave: '60', etiqueta: '60 a 89 días', min: 60, max: 89 },
      { clave: '90', etiqueta: '90 días o más', min: 90, max: Infinity },
    ].map((t) => {
      const de = deudores.filter((x) => x.dias >= t.min && x.dias <= t.max);
      return { clave: t.clave, etiqueta: t.etiqueta, pacientes: de.length, monto: n(de.reduce((s, x) => s + x.saldo, 0)) };
    });
    return { total: n(deudores.reduce((s, x) => s + x.saldo, 0)), pacientes: deudores.length, tramos, deudores };
  }
}
