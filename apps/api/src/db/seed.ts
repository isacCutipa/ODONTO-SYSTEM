/**
 * Datos de demostración (todos ficticios).
 * Borra el contenido actual y lo vuelve a crear: úsalo solo en desarrollo.
 *   npm run db:seed
 */
import '../common/env';
import { hashSync } from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { hoyLima } from '../common/fechas';
import * as s from './schema';
import { MEDICAMENTOS_BASICOS, SUGERIDOS_POR_TRATAMIENTO } from '../recetas/basicos';
import { PLANTILLAS_BASICAS } from '../consentimientos/basicas';
import { LOGO_ODONTO_FAMILY } from './logo-odonto-family';

const CLAVE_DEMO = 'demo1234';

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('No ejecutes el seed en producción');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema: s });

  await db.execute(sql`truncate table consentimientos, plantillas_consentimiento, recetas, medicamentos, cuotas, descuentos, odontograma_instantaneas, atenciones, procedimientos, movimientos_caja, tratamientos, evoluciones, odontograma_historial, odontograma_protesis,
    odontograma_piezas, citas, pacientes, usuario_sedes, usuarios, sedes restart identity cascade`);

  // ── Sede (la clínica tiene una sola; la tabla queda por si algún día abren otra) ──
  // Marca de la clínica: color, logo, letra y lema (se cambia en Configuración → Marca)
  const marca = { color: '#4a6cd8', logo: LOGO_ODONTO_FAMILY, logoMonocromo: true, letra: 'cursiva', lema: 'Consultorio odontológico' };
  await db.insert(s.configuracion).values({ clave: 'marca', valor: marca })
    .onConflictDoUpdate({ target: s.configuracion.clave, set: { valor: marca } });

  const [centro] = await db.insert(s.sedes).values([
    {
      nombre: 'Odonto-Family', direccion: 'Calle Peral N° 316, Of. 303', distrito: 'Cercado de Arequipa', ciudad: 'Arequipa',
      telefono: '054-213147', whatsapp: '941 934 546', email: 'citas@odontofamily.pe',
      horario: 'Lun a vie 9:00–13:00 y 15:30–19:30 · Sáb 9:00–13:00',
      turnos: [
        ...[1, 2, 3, 4, 5].flatMap((dia) => [{ dia, desde: '09:00', hasta: '13:00' }, { dia, desde: '15:30', hasta: '19:30' }]),
        { dia: 6, desde: '09:00', hasta: '13:00' },
      ],
    },
  ]).returning();

  // ── Usuarios: administradora (no atiende), dos doctores y recepción ──
  const passwordHash = hashSync(CLAVE_DEMO, 10);
  const [lucia, carlos, admin, ana] = await db.insert(s.usuarios).values([
    { nombre: 'Dra. Lucía Ramos', email: 'doctora@odontofamily.pe', passwordHash, rol: 'doctor', esDoctor: true, especialidad: 'Endodoncia y ortodoncia', cop: '12345', telefono: '987 100 200', color: '#F47C5B' },
    { nombre: 'Dr. Carlos Mendoza', email: 'doctor@odontofamily.pe', passwordHash, rol: 'doctor', esDoctor: true, especialidad: 'Odontología general', cop: '23456', color: '#2B59D9' },
    { nombre: 'Patricia Salas', email: 'admin@odontofamily.pe', passwordHash, rol: 'admin' },
    { nombre: 'Ana Torres', email: 'recepcion@odontofamily.pe', passwordHash, rol: 'recepcion' },
  ]).returning();
  await db.insert(s.usuarioSedes).values([lucia, carlos, admin, ana].map((u) => ({ usuarioId: u.id, sedeId: centro.id })));

  // ── Catálogo de procedimientos (precio sugerido y efecto en el odontograma) ──
  // Las reglas dicen cuándo se recomienda solo al generar el plan desde el odontograma
  const catalogo = await db.insert(s.procedimientos).values([
    { nombre: 'Consulta y evaluación', categoria: 'Diagnóstico', precio: '50.00', duracionMin: 20 },
    { nombre: 'Profilaxis y destartraje', categoria: 'Prevención', precio: '120.00', duracionMin: 40 },
    { nombre: 'Sellante de fosas y fisuras', categoria: 'Prevención', precio: '60.00', efecto: 'restauracion', duracionMin: 20 },
    { nombre: 'Resina compuesta', categoria: 'Operatoria', precio: '180.00', efecto: 'restauracion', duracionMin: 30,
      reglas: [{ hallazgo: 'caries', piezas: 'todas', carasMax: 2 }, { hallazgo: 'caries', piezas: 'anteriores', carasMin: 3 }] },
    { nombre: 'Incrustación (onlay)', categoria: 'Operatoria', precio: '450.00', efecto: 'restauracion', duracionMin: 60,
      reglas: [{ hallazgo: 'caries', piezas: 'premolares', carasMin: 3 }, { hallazgo: 'caries', piezas: 'molares', carasMin: 3 }] },
    { nombre: 'Exodoncia simple', categoria: 'Cirugía', precio: '150.00', efecto: 'exodoncia', duracionMin: 30,
      reglas: [{ hallazgo: 'extraccion', piezas: 'todas' }] },
    { nombre: 'Exodoncia de tercera molar', categoria: 'Cirugía', precio: '250.00', efecto: 'exodoncia', duracionMin: 60,
      reglas: [{ hallazgo: 'extraccion', piezas: 'terceras_molares' }] },
    { nombre: 'Exodoncia de diente temporal', categoria: 'Cirugía', precio: '80.00', efecto: 'exodoncia', duracionMin: 20,
      reglas: [{ hallazgo: 'extraccion', piezas: 'temporales' }] },
    { nombre: 'Endodoncia', categoria: 'Endodoncia', precio: '450.00', efecto: 'endodoncia', duracionMin: 90 },
    { nombre: 'Corona metal-porcelana', categoria: 'Rehabilitación', precio: '800.00', efecto: 'corona', duracionMin: 60,
      reglas: [{ hallazgo: 'endodoncia', piezas: 'todas' }] },
    { nombre: 'Corona de zirconio', categoria: 'Rehabilitación', precio: '1200.00', efecto: 'corona', duracionMin: 60 },
    { nombre: 'Implante dental', categoria: 'Rehabilitación', precio: '3500.00', efecto: 'implante', duracionMin: 90 },
    { nombre: 'Prótesis parcial fija (por pieza)', categoria: 'Rehabilitación', precio: '700.00', precioPorPieza: true, efecto: 'protesis', duracionMin: 60,
      reglas: [{ hallazgo: 'protesis_mala', piezas: 'todas' }] },
    { nombre: 'Control de ortodoncia', categoria: 'Ortodoncia', precio: '250.00', duracionMin: 30 },
    { nombre: 'Blanqueamiento', categoria: 'Estética', precio: '600.00', duracionMin: 60 },
    { nombre: 'Placa miorrelajante', categoria: 'Otros', precio: '450.00', duracionMin: 30 },
]).returning();
  const proc = (nombre: string) => catalogo.find((c) => c.nombre === nombre)!.id;

  // ── Medicamentos con su posología habitual (valores de referencia: el doctor los ajusta en cada receta) ──
  const meds = await db.insert(s.medicamentos).values(MEDICAMENTOS_BASICOS).returning();
  const med = (nombre: string) => meds.find((m) => m.nombre === nombre)!.id;
  for (const [nombre, lista] of Object.entries(SUGERIDOS_POR_TRATAMIENTO)) {
    await db.update(s.procedimientos).set({ medicamentoIds: lista.map(med) }).where(eq(s.procedimientos.id, proc(nombre)));
  }

  // ── Plantillas de consentimiento (general + específicas, vinculadas a los tratamientos riesgosos) ──
  const plantillas = await db.insert(s.plantillasConsentimiento).values(PLANTILLAS_BASICAS.map(({ tratamientos, efectos, ...p }) => ({
    ...p,
    procedimientoIds: catalogo.filter((c) => tratamientos.includes(c.nombre) || (c.efecto && efectos.includes(c.efecto))).map((c) => c.id),
  }))).returning();


  // ════════════════════════════════════════════════════════════════════
  //  CASOS PARA AUDITAR (ver docs/AUDITORIA.md). Las citas de "hoy" se ponen
  //  a partir de la hora en que corres el seed, para que siempre se puedan atender.
  // ════════════════════════════════════════════════════════════════════
  const ahora = Date.now();
  const hoy = hoyLima();
  const diaMas = (n: number) => new Date(new Date(`${hoy}T12:00:00-05:00`).getTime() + n * 864e5).toISOString().slice(0, 10);
  const manana = diaMas(1);
  const aLas = (fecha: string, hhmm: string) => new Date(`${fecha}T${hhmm}:00-05:00`);
  const horaLima = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }).format(d));
  const QUINCE = 15 * 60_000;
  // Primera cita de los casos: el próximo cuarto de hora (si ya es muy tarde o muy temprano, el siguiente día hábil a las 9)
  let base = new Date(Math.ceil((ahora + QUINCE) / QUINCE) * QUINCE);
  if (horaLima(base) >= 17) base = aLas(manana, '09:00');
  else if (horaLima(base) < 8) base = aLas(hoy, '08:00');
  const masMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
  const hace = (dias: number, hhmm = '10:00') => new Date(aLas(hoy, hhmm).getTime() - dias * 864e5);

  const basica = (alergias: string | null, motivo: string, por = 'Ana Torres') => ({
    basicaEn: new Date(ahora - 3600_000).toISOString(), basicaPor: por, motivoConsulta: motivo,
    antecedentes: Object.fromEntries(['alergias', 'medicacion', 'coagulacion', 'hta', 'diabetes', 'cardio', 'anestesia', 'embarazo']
      .map((k) => [k, k === 'alergias' && alergias ? { si: true, detalle: alergias } : { si: false, detalle: '' }])),
  });

  // ── Pacientes: cada uno es un caso ──
  type P = { nombres: string; apellidos: string; dni: string; nac: string; sexo: string; tel: string; alergias: string | null; verificado: boolean; anamnesis: Record<string, unknown>; email?: string; direccion?: string };
  const filas: Record<string, P> = {
    // C1 · Ya vino antes y hoy tiene su cita (sesión 1 del plan: dos resinas). Alérgica a la penicilina.
    maria: { nombres: 'María Elena', apellidos: 'Quispe Huamán', dni: '45879632', nac: '1992-03-21', sexo: 'Femenino', tel: '987654321', alergias: 'Penicilina (urticaria)', verificado: true, email: 'maria.quispe@correo.pe', direccion: 'Jr. Las Begonias 312, San Juan de Lurigancho',
      anamnesis: {
        completadaEn: hace(8).toISOString(), completadaPor: 'Ana Torres',
        estadoCivil: 'Casado(a)', ocupacion: 'Contadora', seguro: 'EsSalud', contactoEmergencia: 'Jorge Quispe (esposo) · 987 111 222',
        motivoConsulta: 'Sensibilidad al frío en molares superiores derechos.', enfermedadActual: 'Hace 2 meses, empeora con bebidas frías.',
        antecedentes: {
          hta: { si: false, detalle: '' }, diabetes: { si: false, detalle: '' }, cardio: { si: false, detalle: '' },
          hepatitis: { si: false, detalle: '' }, vih: { si: false, detalle: '' }, asma: { si: true, detalle: 'Leve, usa salbutamol ocasional' },
          epilepsia: { si: false, detalle: '' }, coagulacion: { si: false, detalle: '' }, anestesia: { si: false, detalle: '' },
          alergias: { si: true, detalle: 'Penicilina (urticaria)' }, medicacion: { si: false, detalle: '' }, cirugias: { si: false, detalle: '' },
          embarazo: { si: false, detalle: '' }, fuma: { si: false, detalle: '' }, bruxismo: { si: true, detalle: 'Nocturno' },
        },
        cepillado: '2 veces al día', hiloDental: 'A veces', higieneOral: 'Regular',
        vitales: { presion: '110/70', fc: '72', peso: '62', talla: '1.58' },
      } },
    // C2 · Ya vino antes: hoy sigue su endodoncia. Alérgico a los AINEs, con una cuota vencida y sin consentimiento de endodoncia.
    jose: { nombres: 'José Luis', apellidos: 'Mamani Torres', dni: '70214589', nac: '1985-07-02', sexo: 'Masculino', tel: '951234876', alergias: 'AINEs (ibuprofeno)', verificado: true, direccion: 'Av. Próceres 1180, SJL',
      anamnesis: { ...basica('AINEs (ibuprofeno)', 'Dolor intenso en molar inferior izquierdo', 'Dr. Carlos Mendoza'), basicaEn: hace(15).toISOString() } },
    // N1 · Primera vez, ya agendado y recepción le llenó la historia básica: el doctor entra directo al odontograma.
    jorge: { nombres: 'Jorge', apellidos: 'Ccama Vilca', dni: '43987521', nac: '1982-04-17', sexo: 'Masculino', tel: '956231478', alergias: null, verificado: true,
      anamnesis: basica(null, 'Evaluación general, quiere hacerse una limpieza') },
    // N2 · Primera vez, ya agendada, sin historia y menor de edad (firma un familiar).
    camila: { nombres: 'Camila', apellidos: 'Ríos Paredes', dni: '74125896', nac: '2010-02-19', sexo: 'Femenino', tel: '954887312', alergias: null, verificado: true, anamnesis: {} },
    // N3 · Registrado por recepción, sin historia y sin cita (llega sin cita).
    diego: { nombres: 'Diego', apellidos: 'Salazar Ríos', dni: '75896412', nac: '2001-05-08', sexo: 'Masculino', tel: '998120455', alergias: null, verificado: false, anamnesis: {} },
    // A1 · Su cita de hoy ya pasó y no vino (para "No asistió").
    luis: { nombres: 'Luis Alberto', apellidos: 'Condori Apaza', dni: '46325871', nac: '1990-01-30', sexo: 'Masculino', tel: '945778210', alergias: 'Látex', verificado: true, anamnesis: basica('Látex', 'Control') },
    // A2 · Pidió otra fecha desde su enlace.
    rosa: { nombres: 'Rosa María', apellidos: 'Huanca Ccori', dni: '41258963', nac: '1978-09-12', sexo: 'Femenino', tel: '963441908', alergias: null, verificado: true, anamnesis: basica(null, 'Control de resinas') },
    // A3 · Cita cancelada hoy (para volver a activarla).
    valeria: { nombres: 'Valeria', apellidos: 'Choque Mena', dni: '73654128', nac: '1998-06-25', sexo: 'Femenino', tel: '912345678', alergias: null, verificado: true, anamnesis: {} },
    // A4 · Cita mañana temprano, confirmada (en su enlace ya no puede cancelar: faltan menos de 24 h).
    analucia: { nombres: 'Ana Lucía', apellidos: 'Flores Gutiérrez', dni: '72563014', nac: '2008-11-15', sexo: 'Femenino', tel: '912556778', alergias: null, verificado: true, anamnesis: basica(null, 'Control de ortodoncia') },
    // A5 · Cita pasado mañana, sin recordatorio (en su enlace sí puede pedir cambio o cancelar).
    pedro: { nombres: 'Pedro', apellidos: 'Huamán Lazo', dni: '40236589', nac: '1969-12-03', sexo: 'Masculino', tel: '987112334', alergias: null, verificado: false, anamnesis: basica(null, 'Profilaxis') },
  };
  const claves = Object.keys(filas);
  const creados = await db.insert(s.pacientes).values(claves.map((k, i) => {
    const f = filas[k];
    return {
      hc: `HC-${String(i + 1).padStart(6, '0')}`, nombres: f.nombres, apellidos: f.apellidos, dni: f.dni, dniVerificado: f.verificado,
      fechaNacimiento: f.nac, sexo: f.sexo, telefono: f.tel, alergias: f.alergias, email: f.email ?? null, direccion: f.direccion ?? 'Lima', anamnesis: f.anamnesis,
    };
  })).returning();
  const pac = Object.fromEntries(claves.map((k, i) => [k, creados[i]])) as Record<keyof typeof filas, (typeof creados)[number]>;

  // ── Citas ──
  type Estado = (typeof s.estadoCitaEnum.enumValues)[number];
  const creada = (cuando: Date, por = 'Ana Torres'): s.MovimientoCita => ({ en: cuando.toISOString(), estado: 'pendiente', por, nota: 'Cita creada' });
  const cita = (p: keyof typeof filas, doctorId: number, inicio: Date, min: number, motivo: string, estado: Estado, extra: Partial<typeof s.citas.$inferInsert> = {}) => ({
    pacienteId: pac[p].id, doctorId, sedeId: centro.id, inicio, fin: masMin(inicio, min), motivo, estado,
    token: randomBytes(9).toString('base64url'), historial: [creada(hace(3))], ...extra,
  });
  const ayer = new Date(ahora - 864e5).toISOString();
  const pasada = new Date(Math.max(aLas(hoy, '08:00').getTime(), Math.floor((ahora - 75 * 60_000) / QUINCE) * QUINCE));
  const [cMaria, , , cJose] = await db.insert(s.citas).values([
    cita('maria', lucia.id, base, 60, 'Resinas · piezas 16 y 24', 'confirmada', { recordatorioEnviadoEn: new Date(ayer), historial: [creada(hace(8)), { en: ayer, estado: 'confirmada', por: 'Paciente' }] }),
    cita('jorge', carlos.id, base, 30, 'Evaluación inicial', 'confirmada', { historial: [creada(hace(2)), { en: ayer, estado: 'confirmada', por: 'Ana Torres', nota: 'Confirmó por teléfono' }] }),
    cita('camila', lucia.id, masMin(base, 60), 30, 'Evaluación inicial', 'pendiente'),
    cita('jose', carlos.id, masMin(base, 45), 90, 'Endodoncia · pieza 36', 'confirmada', { recordatorioEnviadoEn: new Date(ayer), historial: [creada(hace(15), 'Dr. Carlos Mendoza'), { en: ayer, estado: 'confirmada', por: 'Paciente' }] }),
    cita('valeria', lucia.id, masMin(base, 105), 45, 'Evaluación inicial', 'cancelada', { historial: [creada(hace(3)), { en: ayer, estado: 'cancelada', por: 'Ana Torres', nota: 'El paciente avisó por teléfono que viaja' }] }),
    cita('luis', lucia.id, pasada, 30, 'Control', 'pendiente'),
    cita('rosa', lucia.id, aLas(manana, '16:00'), 30, 'Control de resinas', 'reprogramar', { recordatorioEnviadoEn: new Date(ayer), solicitud: 'Por la tarde, después de las 4 p. m. · la próxima semana',
      historial: [creada(hace(5)), { en: ayer, estado: 'reprogramar', por: 'Paciente', nota: 'Por la tarde, después de las 4 p. m. · la próxima semana' }] }),
    cita('analucia', carlos.id, aLas(manana, '08:30'), 30, 'Control de ortodoncia', 'confirmada', { recordatorioEnviadoEn: new Date(ayer), historial: [creada(hace(6)), { en: ayer, estado: 'confirmada', por: 'Paciente' }] }),
    cita('pedro', lucia.id, aLas(diaMas(2), '11:00'), 40, 'Profilaxis', 'pendiente'),
  ]).returning();

  // ── María (C1): odontograma, una atención cerrada hace 8 días, plan por sesiones y receta ──
  const maria = pac.maria;
  await db.update(s.pacientes).set({ especificacionesOdontograma: 'Bruxismo nocturno: se sugiere placa miorrelajante. Higiene oral regular.' }).where(eq(s.pacientes.id, maria.id));
  await db.insert(s.odontogramaPiezas).values([
    { pacienteId: maria.id, pieza: 16, caras: { o: 'caries' }, siglas: [{ texto: 'CD', color: 'rojo' }], actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 24, caras: { d: 'caries' }, actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 46, caras: { o: 'caries', v: 'caries' }, actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 11, caras: { m: 'restauracion' }, siglas: [{ texto: 'R', color: 'azul' }], actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 21, caras: { m: 'restauracion' }, siglas: [{ texto: 'R', color: 'azul' }], actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 26, estado: 'corona', siglas: [{ texto: 'CMC', color: 'azul' }], nota: 'Corona metal-porcelana en buen estado', actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 36, caras: { o: 'restauracion' }, estado: 'endodoncia', siglas: [{ texto: 'TC', color: 'azul' }, { texto: 'AM', color: 'azul' }], actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 48, estado: 'extraccion', nota: 'Semi-retenida', actualizadoPor: lucia.id },
    { pacienteId: maria.id, pieza: 38, estado: 'ausente', actualizadoPor: lucia.id },
  ]);
  await db.insert(s.odontogramaProtesis).values({ pacienteId: maria.id, inicio: 13, fin: 15, estado: 'malo', creadoPor: lucia.id });
  const haceOcho = hace(8);
  const [atMaria] = await db.insert(s.atenciones).values({
    pacienteId: maria.id, doctorId: lucia.id, sedeId: centro.id, estado: 'cerrada',
    nota: 'Evaluación inicial, odontograma y radiografías periapicales. Profilaxis y destartraje supragingival.',
    indicaciones: 'Técnica de cepillado de Bass. Control en 1 semana para resinas.',
    inicio: haceOcho, fin: masMin(haceOcho, 45),
  }).returning();
  await db.insert(s.odontogramaHistorial).values([
    { pacienteId: maria.id, pieza: 16, cambio: 'Caries en cara oclusal/incisal', usuarioId: lucia.id, atencionId: atMaria.id, fecha: haceOcho },
    { pacienteId: maria.id, pieza: 48, cambio: 'Extracción indicada', usuarioId: lucia.id, atencionId: atMaria.id, fecha: haceOcho },
    { pacienteId: maria.id, pieza: 26, cambio: 'Corona', usuarioId: lucia.id, atencionId: atMaria.id, fecha: haceOcho },
  ]);
  await db.insert(s.evoluciones).values([
    { pacienteId: maria.id, doctorId: lucia.id, atencionId: atMaria.id, fecha: haceOcho, pieza: null, descripcion: 'Evaluación inicial, odontograma y radiografías periapicales. Se explica el plan de tratamiento y el presupuesto. La paciente acepta.' },
    { pacienteId: maria.id, doctorId: lucia.id, atencionId: atMaria.id, fecha: haceOcho, pieza: 'Todas', descripcion: 'Profilaxis y destartraje supragingival con ultrasonido. Instrucción de higiene oral.' },
  ]);
  const clx = meds.find((m) => m.nombre === 'Clorhexidina')!;
  await db.insert(s.recetas).values({
    pacienteId: maria.id, atencionId: atMaria.id, doctorId: lucia.id, sedeId: centro.id, creadoEn: haceOcho,
    diagnostico: 'Gingivitis asociada a placa bacteriana',
    items: [{ medicamentoId: clx.id, nombre: clx.nombre, concentracion: clx.concentracion, forma: clx.forma, via: clx.via, dosis: clx.dosis,
      frecuencia: clx.frecuencia, duracion: clx.duracion, cantidad: clx.cantidad, indicaciones: clx.indicaciones }],
    indicaciones: 'Cepillado 3 veces al día con técnica de Bass. Usar hilo dental cada noche.',
  });
  const general = plantillas.find((p) => p.tipo === 'general')!;
  const consentimientoGeneral = (pacienteId: number, doctorId: number, cuando: Date, diagnostico: string) => ({
    pacienteId, plantillaId: general.id, doctorId, sedeId: centro.id, titulo: 'Consentimiento general', tipo: 'general' as const, riesgo: general.riesgo,
    diagnostico, procedimiento: general.procedimiento, riesgos: general.riesgos, texto: general.texto, creadoEn: cuando, firmadoEn: cuando,
  });
  await db.insert(s.consentimientos).values(consentimientoGeneral(maria.id, lucia.id, haceOcho, 'Caries dental y gingivitis'));
  await db.insert(s.tratamientos).values([
    { pacienteId: maria.id, procedimientoId: proc('Profilaxis y destartraje'), descripcion: 'Profilaxis y destartraje', fase: 1, precio: '120.00', estado: 'completado', atencionId: atMaria.id, realizadoEn: haceOcho },
    // Sesión 1 (hoy): las dos resinas, ya vinculadas a la cita
    { pacienteId: maria.id, procedimientoId: proc('Resina compuesta'), pieza: '16', caras: ['o'], descripcion: 'Resina compuesta (oclusal)', fase: 1, precio: '180.00', sesion: 1, citaId: cMaria.id },
    { pacienteId: maria.id, procedimientoId: proc('Resina compuesta'), pieza: '24', caras: ['d'], descripcion: 'Resina compuesta (distal)', fase: 1, precio: '180.00', sesion: 1, citaId: cMaria.id },
    // Sesión 2 sin agendar: exodoncia (pide consentimiento) + placa
    { pacienteId: maria.id, procedimientoId: proc('Exodoncia de tercera molar'), pieza: '48', descripcion: 'Exodoncia de tercera molar', fase: 1, precio: '250.00', sesion: 2 },
    { pacienteId: maria.id, procedimientoId: proc('Placa miorrelajante'), descripcion: 'Placa miorrelajante', fase: 2, precio: '450.00', sesion: 2 },
    { pacienteId: maria.id, procedimientoId: proc('Prótesis parcial fija (por pieza)'), pieza: '14', descripcion: 'Rehacer prótesis fija 13–15', fase: 2, precio: '2100.00', sesion: 3 },
  ]);

  // ── José (C2): evaluado hace 15 días; hoy, endodoncia de la 36; luego corona. Plan en cuotas, una vencida ──
  const jose = pac.jose;
  const haceQuince = hace(15, '16:00');
  await db.insert(s.odontogramaPiezas).values([
    { pacienteId: jose.id, pieza: 36, caras: { o: 'caries', m: 'caries', d: 'caries' }, nota: 'Caries profunda, dolor espontáneo', actualizadoPor: carlos.id },
    { pacienteId: jose.id, pieza: 17, estado: 'ausente', actualizadoPor: carlos.id },
    { pacienteId: jose.id, pieza: 25, caras: { o: 'restauracion' }, actualizadoPor: carlos.id },
  ]);
  const [atJose] = await db.insert(s.atenciones).values({
    pacienteId: jose.id, doctorId: carlos.id, sedeId: centro.id, estado: 'cerrada',
    nota: 'Evaluación. Pieza 36 con caries profunda y pulpitis irreversible: se indica endodoncia y corona. Medicación para el dolor (paracetamol: alérgico a AINEs).',
    indicaciones: 'Evitar masticar del lado izquierdo hasta la endodoncia.', inicio: haceQuince, fin: masMin(haceQuince, 30),
  }).returning();
  await db.insert(s.evoluciones).values({ pacienteId: jose.id, doctorId: carlos.id, atencionId: atJose.id, fecha: haceQuince, pieza: '36', descripcion: 'Pulpitis irreversible en 36. Se explica plan: endodoncia + corona. Paciente acepta, paga en 3 cuotas.' });
  await db.insert(s.consentimientos).values(consentimientoGeneral(jose.id, carlos.id, haceQuince, 'Caries profunda en pieza 36'));
  await db.insert(s.tratamientos).values([
    { pacienteId: jose.id, procedimientoId: proc('Consulta y evaluación'), descripcion: 'Consulta y evaluación', fase: 1, precio: '50.00', estado: 'completado', atencionId: atJose.id, realizadoEn: haceQuince },
    { pacienteId: jose.id, procedimientoId: proc('Endodoncia'), pieza: '36', descripcion: 'Endodoncia', fase: 1, precio: '450.00', sesion: 1, citaId: cJose.id },
    { pacienteId: jose.id, procedimientoId: proc('Corona metal-porcelana'), pieza: '36', descripcion: 'Corona metal-porcelana', fase: 1, precio: '800.00', sesion: 2 },
  ]);
  await db.insert(s.cuotas).values([
    { pacienteId: jose.id, numero: 1, monto: '400.00', vence: diaMas(-5), nota: 'Antes de la endodoncia' },
    { pacienteId: jose.id, numero: 2, monto: '450.00', vence: diaMas(25), nota: '' },
    { pacienteId: jose.id, numero: 3, monto: '450.00', vence: diaMas(55), nota: 'Al instalar la corona' },
  ]);
  await db.insert(s.recetas).values({
    pacienteId: jose.id, atencionId: atJose.id, doctorId: carlos.id, sedeId: centro.id, creadoEn: haceQuince, diagnostico: 'Pulpitis irreversible pieza 36',
    items: [(() => { const m = meds.find((x) => x.nombre === 'Paracetamol')!; return { medicamentoId: m.id, nombre: m.nombre, concentracion: m.concentracion, forma: m.forma, via: m.via, dosis: m.dosis, frecuencia: m.frecuencia, duracion: m.duracion, cantidad: m.cantidad, indicaciones: m.indicaciones }; })()],
    indicaciones: 'No tomar ibuprofeno ni otros AINEs (alergia).',
  });

  // Copias del odontograma de las atenciones pasadas: al llegar vacío; el inicial es lo que se encontró
  for (const [p, at, cuando] of [[maria, atMaria, haceOcho], [jose, atJose, haceQuince]] as const) {
    const piezas = await db.select({ pieza: s.odontogramaPiezas.pieza, caras: s.odontogramaPiezas.caras, estado: s.odontogramaPiezas.estado, nota: s.odontogramaPiezas.nota, siglas: s.odontogramaPiezas.siglas })
      .from(s.odontogramaPiezas).where(eq(s.odontogramaPiezas.pacienteId, p.id)).orderBy(s.odontogramaPiezas.pieza);
    const protesis = await db.select({ id: s.odontogramaProtesis.id, inicio: s.odontogramaProtesis.inicio, fin: s.odontogramaProtesis.fin, estado: s.odontogramaProtesis.estado })
      .from(s.odontogramaProtesis).where(eq(s.odontogramaProtesis.pacienteId, p.id));
    await db.insert(s.odontogramaInstantaneas).values([
      { pacienteId: p.id, atencionId: at.id, tipo: 'inicio_sesion', piezas: [], protesis: [], creadoEn: cuando },
      { pacienteId: p.id, atencionId: at.id, tipo: 'inicial', piezas, protesis, creadoEn: cuando },
      { pacienteId: p.id, atencionId: at.id, tipo: 'cierre_sesion', piezas, protesis, creadoEn: cuando },
    ]);
  }

  // ── Caja: pagos de esas atenciones y movimientos de hoy ──
  const h = (hhmm: string) => aLas(hoy, hhmm);
  await db.insert(s.movimientosCaja).values([
    { sedeId: centro.id, tipo: 'ingreso', concepto: 'Atención: profilaxis y destartraje', metodo: 'efectivo', monto: '120.00', pacienteId: maria.id, doctorId: lucia.id, atencionId: atMaria.id, registradoPor: ana.id, fecha: masMin(haceOcho, 50) },
    { sedeId: centro.id, tipo: 'ingreso', concepto: 'Consulta y evaluación', metodo: 'yape', monto: '50.00', pacienteId: jose.id, doctorId: carlos.id, atencionId: atJose.id, registradoPor: ana.id, fecha: masMin(haceQuince, 35) },
    { sedeId: centro.id, tipo: 'ingreso', concepto: 'Cuota de ortodoncia', metodo: 'yape', monto: '250.00', pacienteId: pac.analucia.id, doctorId: lucia.id, registradoPor: ana.id, fecha: h('08:10') },
    { sedeId: centro.id, tipo: 'egreso', concepto: 'Compra de insumos: resinas y anestésicos', metodo: 'transferencia', monto: '420.00', registradoPor: ana.id, fecha: h('08:20') },
  ]);

  console.log('\n  Casos para auditar (detalle en docs/AUDITORIA.md):');
  console.log('    N1 Jorge Ccama        · nuevo, agendado %s con Dr. Carlos, historia básica lista', base.toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' }));
  console.log('    N2 Camila Ríos        · nueva, agendada con Dra. Lucía, sin historia, menor de edad');
  console.log('    N3 Diego Salazar      · registrado sin historia ni cita (llega sin cita)');
  console.log('    C1 María Quispe       · ya vino; hoy resinas (sesión 1) con Dra. Lucía · alérgica a penicilina');
  console.log('    C2 José Mamani        · ya vino; hoy endodoncia con Dr. Carlos · alérgico a AINEs · cuota vencida');
  console.log('    A1–A5 Luis, Rosa, Valeria, Ana Lucía, Pedro · estados de la agenda');
  await pool.end();
  console.log('\n✔ Datos de demostración cargados.\n');
  console.log('  Usuarios (contraseña para todos: %s)', CLAVE_DEMO);
  console.log('    admin@odontofamily.pe      → administradora (no atiende)');
  console.log('    doctora@odontofamily.pe    → Dra. Lucía Ramos');
  console.log('    doctor@odontofamily.pe     → Dr. Carlos Mendoza');
  console.log('    recepcion@odontofamily.pe  → recepción\n');
}

main().catch((e) => { console.error(e); process.exit(1); });
