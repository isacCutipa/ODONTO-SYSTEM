import {
  boolean, date, integer, jsonb, numeric, pgEnum, pgTable, primaryKey,
  serial, text, timestamp, uniqueIndex, index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ───────────── Enumeraciones ─────────────
export const rolEnum = pgEnum('rol', ['admin', 'doctor', 'recepcion']);
export const estadoCitaEnum = pgEnum('estado_cita', [
  'pendiente', 'confirmada', 'en_consulta', 'atendida', 'cancelada', 'reprogramar', 'no_asistio',
]);
export const estadoPiezaEnum = pgEnum('estado_pieza', [
  'extraccion', 'ausente', 'corona', 'endodoncia', 'implante',
]);
export const estadoTratamientoEnum = pgEnum('estado_tratamiento', [
  'pendiente', 'en_proceso', 'completado',
]);
export const tipoMovimientoEnum = pgEnum('tipo_movimiento', ['ingreso', 'egreso']);
export const metodoPagoEnum = pgEnum('metodo_pago', [
  'efectivo', 'yape', 'plin', 'tarjeta', 'transferencia',
]);

// ───────────── Clínica ─────────────
/** Un tramo de atención de un día de la semana (0 = domingo). Un día puede tener dos (mañana y tarde). */
export interface Turno { dia: number; desde: string; hasta: string }

export const sedes = pgTable('sedes', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  direccion: text('direccion').notNull(),
  telefono: text('telefono'), // número general de la clínica
  whatsapp: text('whatsapp'), // número para agendar o reprogramar por WhatsApp
  email: text('email'),
  horario: text('horario'), // texto libre: "Lun a vie 8:00–20:00 · Sáb 8:00–13:00"
  distrito: text('distrito'), // "Cercado de Arequipa": se muestra en la página pública
  ciudad: text('ciudad'),
  mapa: text('mapa'), // enlace de Google Maps (si no, se arma con la dirección)
  // Horario de la clínica por días: la página pública muestra "Abierto ahora" y la agenda no deja agendar fuera de él
  turnos: jsonb('turnos').$type<Turno[]>().notNull().default([]),
});

export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  rol: rolEnum('rol').notNull(),
  esDoctor: boolean('es_doctor').notNull().default(false),
  especialidad: text('especialidad'),
  cop: text('cop'),
  telefono: text('telefono'),
  color: text('color').notNull().default('#2B59D9'),
  activo: boolean('activo').notNull().default(true),
  // Horario propio del doctor (vacío = el de la clínica) y si aparece en la página pública
  turnos: jsonb('turnos').$type<Turno[]>().notNull().default([]),
  enWeb: boolean('en_web').notNull().default(true),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
});

export const usuarioSedes = pgTable('usuario_sedes', {
  usuarioId: integer('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  sedeId: integer('sede_id').notNull().references(() => sedes.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.sedeId] })]);

// ───────────── Pacientes ─────────────
export const pacientes = pgTable('pacientes', {
  id: serial('id').primaryKey(),
  hc: text('hc').notNull().unique(), // número de historia clínica
  nombres: text('nombres').notNull(),
  apellidos: text('apellidos').notNull(),
  // Número del documento (DNI, carné de extranjería o pasaporte); vacío si no tiene (por ejemplo, un bebé)
  dni: text('dni').unique(),
  tipoDocumento: text('tipo_documento').$type<'DNI' | 'CE' | 'PASAPORTE' | 'NINGUNO'>().notNull().default('DNI'),
  dniVerificado: boolean('dni_verificado').notNull().default(false),
  fechaNacimiento: date('fecha_nacimiento'),
  sexo: text('sexo'),
  telefono: text('telefono'),
  email: text('email'),
  direccion: text('direccion'),
  alergias: text('alergias'),
  fuente: text('fuente'), // cómo nos conoció: recomendación, Facebook, TikTok…
  // Ficha de anamnesis personalizable por doctor: se guarda como JSON
  anamnesis: jsonb('anamnesis').$type<Record<string, unknown>>().notNull().default({}),
  // Recuadro "Especificaciones" al pie del odontograma (NTS 188-MINSA)
  especificacionesOdontograma: text('especificaciones_odontograma'),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
});

// ───────────── Agenda ─────────────
/** Cada cambio de una cita: quién, cuándo y por qué. */
export interface MovimientoCita {
  en: string; estado: (typeof estadoCitaEnum.enumValues)[number];
  por: string; // nombre del usuario, o "Paciente" si fue desde su enlace
  nota?: string;
  de?: string; // al reprogramar: el inicio anterior
  tratamientoIds?: number[]; // al cancelar: lo que estaba agendado (para restaurarlo)
}
export const citas = pgTable('citas', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id),
  doctorId: integer('doctor_id').notNull().references(() => usuarios.id),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  inicio: timestamp('inicio', { withTimezone: true }).notNull(),
  fin: timestamp('fin', { withTimezone: true }).notNull(),
  motivo: text('motivo').notNull(),
  estado: estadoCitaEnum('estado').notNull().default('pendiente'),
  // Token del enlace público con el que el paciente confirma o pide reprogramar
  token: text('token').notNull().unique(),
  recordatorioEnviadoEn: timestamp('recordatorio_enviado_en', { withTimezone: true }),
  // Lo último que pidió el paciente desde su enlace ("prefiero por la tarde"); se limpia cuando la clínica actúa
  solicitud: text('solicitud'),
  historial: jsonb('historial').$type<MovimientoCita[]>().notNull().default([]),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('citas_inicio_idx').on(t.inicio), index('citas_sede_idx').on(t.sedeId)]);

/** Tiempo en que no se puede agendar: almuerzo, vacaciones, congreso. Sin doctor = toda la clínica. */
export const bloqueos = pgTable('bloqueos', {
  id: serial('id').primaryKey(),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  doctorId: integer('doctor_id').references(() => usuarios.id, { onDelete: 'cascade' }),
  inicio: timestamp('inicio', { withTimezone: true }).notNull(),
  fin: timestamp('fin', { withTimezone: true }).notNull(),
  motivo: text('motivo').notNull().default(''),
  creadoPor: integer('creado_por').notNull().references(() => usuarios.id),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('bloqueos_inicio_idx').on(t.inicio)]);

// ───────────── Historia clínica ─────────────
export type Cara = 'v' | 'l' | 'm' | 'd' | 'o';
export type MarcaCara = 'caries' | 'restauracion';
export type Caras = Partial<Record<Cara, MarcaCara>>;
/** Sigla de la NTS 188-MINSA en el recuadro de la pieza: rojo = mal estado, azul = buen estado. */
export interface Sigla { texto: string; color: 'rojo' | 'azul' }

export const odontogramaPiezas = pgTable('odontograma_piezas', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  pieza: integer('pieza').notNull(), // numeración FDI (11–48 permanentes, 51–85 temporales)
  caras: jsonb('caras').$type<Caras>().notNull().default({}),
  estado: estadoPiezaEnum('estado'),
  nota: text('nota'),
  siglas: jsonb('siglas').$type<Sigla[]>().notNull().default([]),
  actualizadoPor: integer('actualizado_por').references(() => usuarios.id),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('odontograma_paciente_pieza_idx').on(t.pacienteId, t.pieza)]);

// Prótesis parcial fija (puente): une varias piezas contiguas de una misma arcada
export const odontogramaProtesis = pgTable('odontograma_protesis', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  inicio: integer('inicio').notNull(), // pieza en un extremo (FDI)
  fin: integer('fin').notNull(),       // pieza en el otro extremo
  estado: text('estado').$type<'bueno' | 'malo'>().notNull(), // azul = buen estado, rojo = mal estado
  creadoPor: integer('creado_por').references(() => usuarios.id),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('protesis_paciente_idx').on(t.pacienteId)]);

// Cada cambio del odontograma queda registrado (trazabilidad de la historia clínica)
export const odontogramaHistorial = pgTable('odontograma_historial', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  pieza: integer('pieza').notNull(),
  cambio: text('cambio').notNull(),
  usuarioId: integer('usuario_id').notNull().references(() => usuarios.id),
  atencionId: integer('atencion_id'), // sesión en la que se hizo el cambio (si fue dentro de una atención)
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
});

export const evoluciones = pgTable('evoluciones', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  doctorId: integer('doctor_id').notNull().references(() => usuarios.id),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
  pieza: text('pieza'),
  descripcion: text('descripcion').notNull(),
  atencionId: integer('atencion_id'),
});

export const tratamientos = pgTable('tratamientos', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  pieza: text('pieza'),
  descripcion: text('descripcion').notNull(),
  fase: integer('fase').notNull().default(1),
  precio: numeric('precio', { precision: 10, scale: 2 }).notNull().default('0'),
  estado: estadoTratamientoEnum('estado').notNull().default('pendiente'),
  procedimientoId: integer('procedimiento_id'), // del catálogo: define cómo cambia el odontograma al realizarlo
  caras: jsonb('caras').$type<Cara[]>().notNull().default([]),
  atencionId: integer('atencion_id'), // atención en la que se realizó
  realizadoEn: timestamp('realizado_en', { withTimezone: true }),
  sesion: integer('sesion'), // sesión del plan en la que se piensa hacer (1, 2, 3…)
  citaId: integer('cita_id'), // cita agendada para hacerlo
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
});

// ───────────── Atenciones (una sesión clínica) ─────────────
export const estadoAtencionEnum = pgEnum('estado_atencion', ['en_curso', 'cerrada']);
export const atenciones = pgTable('atenciones', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id),
  doctorId: integer('doctor_id').notNull().references(() => usuarios.id),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  citaId: integer('cita_id').references(() => citas.id).unique(),
  estado: estadoAtencionEnum('estado').notNull().default('en_curso'),
  nota: text('nota').notNull().default(''),         // evolución: qué se hizo y hallazgos
  indicaciones: text('indicaciones').notNull().default(''),
  inicio: timestamp('inicio', { withTimezone: true }).notNull().defaultNow(),
  fin: timestamp('fin', { withTimezone: true }),
  cerradaSola: boolean('cerrada_sola').notNull().default(false), // se cerró sola por quedar abierta de un día para otro
}, (t) => [index('atenciones_paciente_idx').on(t.pacienteId)]);

// Catálogo de procedimientos: precio sugerido y efecto en el odontograma al realizarlo
export type EfectoProcedimiento = 'restauracion' | 'exodoncia' | 'endodoncia' | 'corona' | 'implante' | 'protesis';
/** Lo que se ve en el odontograma y dispara una recomendación. */
export type Hallazgo = 'caries' | 'extraccion' | 'ausente' | 'endodoncia' | 'protesis_mala';
export type GrupoPiezas = 'todas' | 'anteriores' | 'premolares' | 'molares' | 'terceras_molares' | 'temporales';
/** "Recomiéndalo cuando haya <hallazgo> en <piezas> (con tantas caras con caries)". */
export interface Regla { hallazgo: Hallazgo; piezas: GrupoPiezas; carasMin?: number | null; carasMax?: number | null }
export const procedimientos = pgTable('procedimientos', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  categoria: text('categoria').notNull().default('Otros'),
  precio: numeric('precio', { precision: 10, scale: 2 }).notNull().default('0'),
  precioPorPieza: boolean('precio_por_pieza').notNull().default(false), // p. ej. prótesis: precio × piezas del puente
  efecto: text('efecto').$type<EfectoProcedimiento>(),
  duracionMin: integer('duracion_min').notNull().default(30), // para calcular la duración de la cita
  reglas: jsonb('reglas').$type<Regla[]>().notNull().default([]),
  medicamentoIds: jsonb('medicamento_ids').$type<number[]>().notNull().default([]), // lo que se suele recetar tras hacerlo
  activo: boolean('activo').notNull().default(true),
});

// ───────────── Recetas ─────────────
// Catálogo de medicamentos con su posología habitual (el doctor la ajusta en cada receta)
export const medicamentos = pgTable('medicamentos', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(), // genérico: "Amoxicilina"
  concentracion: text('concentracion').notNull().default(''), // "500 mg"
  forma: text('forma').notNull().default('Tableta'), // tableta, cápsula, enjuague…
  via: text('via').notNull().default('Oral'),
  dosis: text('dosis').notNull().default(''), // "1 cápsula"
  frecuencia: text('frecuencia').notNull().default(''), // "cada 8 horas"
  duracion: text('duracion').notNull().default(''), // "7 días"
  cantidad: text('cantidad').notNull().default(''), // "21 cápsulas"
  indicaciones: text('indicaciones').notNull().default(''),
  grupo: text('grupo').notNull().default('Otro'), // antibiótico, analgésico…
  alergeno: text('alergeno'), // si el paciente es alérgico a esto, se avisa
  activo: boolean('activo').notNull().default(true),
});

export interface ItemReceta {
  medicamentoId: number | null; nombre: string; concentracion: string; forma: string; via: string;
  dosis: string; frecuencia: string; duracion: string; cantidad: string; indicaciones: string;
}
export const recetas = pgTable('recetas', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  atencionId: integer('atencion_id'),
  doctorId: integer('doctor_id').notNull().references(() => usuarios.id),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  diagnostico: text('diagnostico').notNull().default(''),
  items: jsonb('items').$type<ItemReceta[]>().notNull().default([]),
  indicaciones: text('indicaciones').notNull().default(''),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('recetas_paciente_idx').on(t.pacienteId)]);

// ───────────── Consentimientos informados ─────────────
export type TipoConsentimiento = 'general' | 'especifico';
export type RiesgoConsentimiento = 'bajo' | 'medio' | 'alto';
// Plantillas: la general (se firma una vez) y las específicas para los tratamientos riesgosos
export const plantillasConsentimiento = pgTable('plantillas_consentimiento', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(), // "Exodoncia / tercera molar"
  tipo: text('tipo').$type<TipoConsentimiento>().notNull().default('especifico'),
  riesgo: text('riesgo').$type<RiesgoConsentimiento>().notNull().default('medio'),
  procedimiento: text('procedimiento').notNull().default(''), // cómo se nombra en el documento
  riesgos: jsonb('riesgos').$type<string[]>().notNull().default([]),
  texto: text('texto').notNull().default(''), // párrafos legales (separados por línea en blanco)
  procedimientoIds: jsonb('procedimiento_ids').$type<number[]>().notNull().default([]), // tratamientos que lo piden
  activo: boolean('activo').notNull().default(true),
});

export interface Representante { nombre: string; dni: string; parentesco: string }
// Cada consentimiento guarda una copia del texto tal como se firmó
export const consentimientos = pgTable('consentimientos', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  plantillaId: integer('plantilla_id'),
  doctorId: integer('doctor_id').notNull().references(() => usuarios.id),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  titulo: text('titulo').notNull(),
  tipo: text('tipo').$type<TipoConsentimiento>().notNull().default('especifico'),
  riesgo: text('riesgo').$type<RiesgoConsentimiento>().notNull().default('medio'),
  diagnostico: text('diagnostico').notNull().default(''),
  procedimiento: text('procedimiento').notNull().default(''),
  riesgos: jsonb('riesgos').$type<string[]>().notNull().default([]),
  texto: text('texto').notNull().default(''),
  representante: jsonb('representante').$type<Representante | null>(), // si firma un familiar directo
  firma: text('firma'), // firma en pantalla (imagen PNG en base64)
  foto: text('foto'), // foto de la hoja firmada con huella (JPEG en base64)
  firmadoEn: timestamp('firmado_en', { withTimezone: true }), // null = pendiente de firma
  revocadoEn: timestamp('revocado_en', { withTimezone: true }),
  revocadoPor: text('revocado_por'),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('consentimientos_paciente_idx').on(t.pacienteId)]);

// Copias del odontograma: la inicial (se conserva siempre) y la de cada sesión
export const odontogramaInstantaneas = pgTable('odontograma_instantaneas', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  atencionId: integer('atencion_id'),
  tipo: text('tipo').$type<'inicial' | 'inicio_sesion' | 'cierre_sesion'>().notNull(),
  piezas: jsonb('piezas').notNull(),
  protesis: jsonb('protesis').notNull(),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('instantaneas_paciente_idx').on(t.pacienteId)]);

// ───────────── Caja ─────────────
export const movimientosCaja = pgTable('movimientos_caja', {
  id: serial('id').primaryKey(),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  tipo: tipoMovimientoEnum('tipo').notNull(),
  concepto: text('concepto').notNull(),
  metodo: metodoPagoEnum('metodo').notNull(),
  monto: numeric('monto', { precision: 10, scale: 2 }).notNull(),
  pacienteId: integer('paciente_id').references(() => pacientes.id),
  doctorId: integer('doctor_id').references(() => usuarios.id),
  atencionId: integer('atencion_id'), // pago hecho dentro de una atención
  registradoPor: integer('registrado_por').notNull().references(() => usuarios.id),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('caja_fecha_idx').on(t.fecha)]);

/** Cierre de caja del día: el efectivo contado contra lo que dice el sistema. */
export const cierresCaja = pgTable('cierres_caja', {
  id: serial('id').primaryKey(),
  sedeId: integer('sede_id').notNull().references(() => sedes.id),
  fecha: date('fecha').notNull(),
  esperado: numeric('esperado', { precision: 10, scale: 2 }).notNull(), // efectivo según el sistema
  contado: numeric('contado', { precision: 10, scale: 2 }).notNull(),   // efectivo contado en la caja
  digital: numeric('digital', { precision: 10, scale: 2 }).notNull().default('0'), // Yape, Plin, tarjeta… del día
  nota: text('nota').notNull().default(''),
  cerradoPor: integer('cerrado_por').notNull().references(() => usuarios.id),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('cierre_sede_fecha_idx').on(t.sedeId, t.fecha)]);

// ───────────── Cuenta del paciente: descuentos y cuotas ─────────────
// Descuento al tratamiento completo ('plan') o a un cobro puntual ('cobro')
export const descuentos = pgTable('descuentos', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  alcance: text('alcance').$type<'plan' | 'cobro'>().notNull(),
  monto: numeric('monto', { precision: 10, scale: 2 }).notNull(),
  porcentaje: numeric('porcentaje', { precision: 5, scale: 2 }), // si se dio en %, para mostrarlo
  motivo: text('motivo').notNull().default(''),
  atencionId: integer('atencion_id'),
  movimientoId: integer('movimiento_id'), // el pago al que acompaña (descuento de cobro)
  creadoPor: integer('creado_por').notNull().references(() => usuarios.id),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('descuentos_paciente_idx').on(t.pacienteId)]);

// Cronograma de pagos del tratamiento: los pagos se van aplicando a las cuotas en orden
export const cuotas = pgTable('cuotas', {
  id: serial('id').primaryKey(),
  pacienteId: integer('paciente_id').notNull().references(() => pacientes.id, { onDelete: 'cascade' }),
  numero: integer('numero').notNull(),
  monto: numeric('monto', { precision: 10, scale: 2 }).notNull(),
  vence: date('vence').notNull(),
  nota: text('nota').notNull().default(''),
}, (t) => [index('cuotas_paciente_idx').on(t.pacienteId)]);

// ───────────── Relaciones ─────────────
export const usuariosRel = relations(usuarios, ({ many }) => ({ sedes: many(usuarioSedes) }));
export const usuarioSedesRel = relations(usuarioSedes, ({ one }) => ({
  usuario: one(usuarios, { fields: [usuarioSedes.usuarioId], references: [usuarios.id] }),
  sede: one(sedes, { fields: [usuarioSedes.sedeId], references: [sedes.id] }),
}));
export const citasRel = relations(citas, ({ one }) => ({
  paciente: one(pacientes, { fields: [citas.pacienteId], references: [pacientes.id] }),
  doctor: one(usuarios, { fields: [citas.doctorId], references: [usuarios.id] }),
  sede: one(sedes, { fields: [citas.sedeId], references: [sedes.id] }),
}));
export const evolucionesRel = relations(evoluciones, ({ one }) => ({
  doctor: one(usuarios, { fields: [evoluciones.doctorId], references: [usuarios.id] }),
}));
export const historialRel = relations(odontogramaHistorial, ({ one }) => ({
  usuario: one(usuarios, { fields: [odontogramaHistorial.usuarioId], references: [usuarios.id] }),
}));
export const atencionesRel = relations(atenciones, ({ one }) => ({
  paciente: one(pacientes, { fields: [atenciones.pacienteId], references: [pacientes.id] }),
  doctor: one(usuarios, { fields: [atenciones.doctorId], references: [usuarios.id] }),
  sede: one(sedes, { fields: [atenciones.sedeId], references: [sedes.id] }),
  cita: one(citas, { fields: [atenciones.citaId], references: [citas.id] }),
}));
export const recetasRel = relations(recetas, ({ one }) => ({
  paciente: one(pacientes, { fields: [recetas.pacienteId], references: [pacientes.id] }),
  doctor: one(usuarios, { fields: [recetas.doctorId], references: [usuarios.id] }),
  sede: one(sedes, { fields: [recetas.sedeId], references: [sedes.id] }),
}));
export const consentimientosRel = relations(consentimientos, ({ one }) => ({
  paciente: one(pacientes, { fields: [consentimientos.pacienteId], references: [pacientes.id] }),
  doctor: one(usuarios, { fields: [consentimientos.doctorId], references: [usuarios.id] }),
  sede: one(sedes, { fields: [consentimientos.sedeId], references: [sedes.id] }),
}));
export const movimientosRel = relations(movimientosCaja, ({ one }) => ({
  paciente: one(pacientes, { fields: [movimientosCaja.pacienteId], references: [pacientes.id] }),
  doctor: one(usuarios, { fields: [movimientosCaja.doctorId], references: [usuarios.id] }),
}));

// ───────────── Consulta de DNI ─────────────
// DNI ya consultados: se reutilizan para no gastar el cupo mensual del proveedor
export const dniCache = pgTable('dni_cache', {
  dni: text('dni').primaryKey(),
  nombres: text('nombres').notNull(),
  apellidos: text('apellidos').notNull(),
  proveedor: text('proveedor').notNull(),
  consultadoEn: timestamp('consultado_en', { withTimezone: true }).notNull().defaultNow(),
});

// Cada consulta a un proveedor externo, para llevar la cuenta del cupo mensual
export const dniConsultas = pgTable('dni_consultas', {
  id: serial('id').primaryKey(),
  proveedor: text('proveedor').notNull(),
  dni: text('dni').notNull(),
  resultado: text('resultado').notNull(), // ok | no_encontrado | limite | token | red | error
  usuarioId: integer('usuario_id').references(() => usuarios.id),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('dni_consultas_fecha_idx').on(t.proveedor, t.fecha)]);

// Ajustes del sistema que se cambian desde la pantalla de Configuración
export const configuracion = pgTable('configuracion', {
  clave: text('clave').primaryKey(),
  valor: jsonb('valor').notNull(),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
});
