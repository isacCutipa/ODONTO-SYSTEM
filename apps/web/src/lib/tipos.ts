import type { Turno } from './horario';
export type Rol = 'admin' | 'doctor' | 'recepcion';

export interface Sede {
  id: number; nombre: string; direccion: string; telefono: string | null;
  whatsapp?: string | null; email?: string | null; horario?: string | null;
  distrito?: string | null; ciudad?: string | null; mapa?: string | null; turnos?: Turno[];
}

export interface UsuarioSesion {
  id: number; nombre: string; rol: Rol; esDoctor: boolean; sedeId: number;
  email: string; especialidad: string | null; color: string; telefono?: string | null; cop?: string | null;
}
/** Usuario tal como lo ve la administración (y uno mismo en su perfil). */
export interface UsuarioClinica {
  id: number; nombre: string; email: string; telefono: string | null; rol: Rol; esDoctor: boolean;
  especialidad: string | null; cop: string | null; color: string; activo: boolean; creadoEn: string;
  turnos: Turno[]; enWeb: boolean;
}

export interface Doctor { id: number; nombre: string; especialidad: string | null; color: string; cop: string | null; turnos?: Turno[] }

export type TipoDocumento = 'DNI' | 'CE' | 'PASAPORTE' | 'NINGUNO';
export interface PacienteResumen {
  id: number; hc: string; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; dniVerificado: boolean;
  telefono: string | null; fechaNacimiento: string | null; alergias: string | null;
}
export interface Paciente extends PacienteResumen {
  sexo: string | null; email: string | null; direccion: string | null; fuente?: string | null;
  anamnesis: Record<string, unknown>; creadoEn: string;
}

export type EstadoCita = 'pendiente' | 'confirmada' | 'en_consulta' | 'atendida' | 'cancelada' | 'reprogramar' | 'no_asistio';
export interface MovimientoCita { en: string; estado: EstadoCita; por: string; nota?: string; de?: string }
export interface Cita {
  id: number; inicio: string; fin: string; motivo: string; estado: EstadoCita;
  recordatorioEnviadoEn: string | null;
  solicitud?: string | null; historial?: MovimientoCita[];
  atencion?: { id: number; estado: EstadoAtencion } | null;
  paciente: { id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; telefono: string | null; historiaLista?: boolean };
  doctor: { id: number; nombre: string; color: string };
  sede: { id: number; nombre: string };
}
export interface Recordatorio extends Omit<Cita, 'fin'> { mensaje: string; enlaceWhatsApp: string | null }

export interface Resumen {
  fecha: string;
  citasHoy: { total: number; confirmadas: number; pendientes: number; atendidas: number };
  pacientesNuevosMes: number; pacientesNuevosMesAnterior: number;
  ingresosHoy: number; ingresosSemana: { dia: string; monto: number }[];
  recordatoriosPorEnviar: number;
}

export interface Evolucion { id: number; fecha: string; pieza: string | null; descripcion: string; doctor: string }
export interface Tratamiento {
  id: number; pieza: string | null; descripcion: string; fase: number; precio: number;
  estado: 'pendiente' | 'en_proceso' | 'completado';
  procedimientoId: number | null; caras: ('v' | 'l' | 'm' | 'd' | 'o')[];
  atencionId: number | null; realizadoEn: string | null;
  sesion: number | null; citaId: number | null;
}
/** Tratamiento tal como lo da /plan: con duración y la cita en la que está agendado. */
export interface ItemPlan extends Tratamiento {
  duracionMin: number; efecto: string | null;
  cita: { id: number; inicio: string; fin: string; estado: EstadoCita; doctor: string; doctorId: number } | null;
}
export type EstadoCuota = 'pagada' | 'parcial' | 'pendiente' | 'vencida';
export interface Cuota { id: number; numero: number; monto: number; vence: string; nota: string; pagado: number; falta: number; estado: EstadoCuota }
export interface Descuento { id: number; alcance: 'plan' | 'cobro'; monto: number; porcentaje: number | null; motivo: string; creadoEn: string; atencionId: number | null }
export interface Plan { tratamientos: ItemPlan[]; cuenta: Cuenta; descuentos: Descuento[] }

// ── Atenciones ──
export type EstadoAtencion = 'en_curso' | 'cerrada';
export type EfectoProcedimiento = 'restauracion' | 'exodoncia' | 'endodoncia' | 'corona' | 'implante' | 'protesis';
export type Hallazgo = 'caries' | 'extraccion' | 'ausente' | 'endodoncia' | 'protesis_mala';
export type GrupoPiezas = 'todas' | 'anteriores' | 'premolares' | 'molares' | 'terceras_molares' | 'temporales';
export interface Regla { hallazgo: Hallazgo; piezas: GrupoPiezas; carasMin?: number | null; carasMax?: number | null }
export interface Procedimiento {
  id: number; nombre: string; categoria: string; precio: number; precioPorPieza: boolean;
  efecto: EfectoProcedimiento | null; duracionMin: number; reglas: Regla[]; medicamentoIds: number[]; activo: boolean;
}
export interface ProcedimientoCatalogo extends Procedimiento { usos: number }
export interface Cuenta {
  totalPlan: number; totalRealizado: number; totalPagado: number; descuentoPlan: number; descuentoCobros: number;
  totalNeto: number; baseCuotas: number; saldo: number; pendientePlan: number;
  cuotas: Cuota[]; proximaCuota: { numero: number; falta: number; vence: string; vencida: boolean } | null;
}
export interface AtencionResumen {
  id: number; inicio: string; fin: string | null; estado: EstadoAtencion;
  doctor: { id: number; nombre: string; color: string }; sede: { id: number; nombre: string };
  procedimientos: string[]; total: number; pagado: number;
}
export interface Atencion {
  id: number; pacienteId: number; estado: EstadoAtencion; inicio: string; fin: string | null; nota: string; indicaciones: string;
  paciente: { id: number; hc: string; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; alergias: string | null; fechaNacimiento: string | null; telefono: string | null };
  doctor: { id: number; nombre: string; color: string; especialidad: string | null };
  sede: { id: number; nombre: string };
  cita: { id: number; inicio: string; motivo: string } | null;
  realizados: Tratamiento[]; pendientes: Tratamiento[];
  pagos: { id: number; monto: number; metodo: MetodoPago; concepto: string; fecha: string; descuento: number }[];
  descuentoHoy: number;
  /** Lo que toca hacer hoy: lo de esta cita, lo de la cita más cercana o la siguiente sesión del plan. */
  toca: { origen: 'cita' | 'cita_cercana' | 'sesion'; etiqueta: string; ids: number[] } | null;
  cambios: { id: number; pieza: number; cambio: string; fecha: string; usuario: string }[];
  cuenta: Cuenta; copiaInicioId: number | null;
}

export interface ProveedorDni {
  id: string; nombre: string; web: string; variableToken: string;
  configurado: boolean; limiteMensual: number; usadasMes: number;
}
export interface EstadoDni { principal: string; respaldo: boolean; dniGuardados: number; proveedores: ProveedorDni[] }
export interface ResultadoDni { dni: string; nombres: string; apellidos: string; proveedor: string; desdeCache: boolean }

export type MetodoPago = 'efectivo' | 'yape' | 'plin' | 'tarjeta' | 'transferencia';
export interface Movimiento {
  id: number; tipo: 'ingreso' | 'egreso'; concepto: string; metodo: MetodoPago; monto: number; fecha: string;
  paciente: { id: number; nombres: string; apellidos: string; hc?: string } | null;
  doctor: { id: number; nombre: string } | null;
}
export interface ResumenCaja { ingresos: number; egresos: number; saldo: number; efectivo: number; digital: number }
export interface HistorialCaja { desde: string; hasta: string; resumen: ResumenCaja; movimientos: Movimiento[]; limitado: boolean }
export interface MovimientoCuenta {
  id: string; fecha: string; tipo: 'cargo' | 'pago' | 'descuento'; detalle: string; nota: string | null;
  monto: number; saldo: number; metodo?: MetodoPago; atencionId?: number | null;
}
export interface EstadoCuenta { cuenta: Cuenta; movimientos: MovimientoCuenta[]; debeDesde: string | null; cargosSinPagar: number }
export interface AtencionEnCurso {
  id: number; pacienteId: number; inicio: string;
  paciente: { nombres: string; apellidos: string }; doctor: { nombre: string };
}
export interface PagosPaciente { resumen: ResumenCaja; movimientos: Movimiento[] }
export interface CierreCaja {
  id: number; fecha: string; esperado: number; contado: number; digital: number; diferencia: number; nota: string; creadoEn: string; por: string;
}
export interface Caja {
  fecha: string;
  resumen: { ingresos: number; egresos: number; saldo: number; efectivo: number; digital: number };
  movimientos: Movimiento[];
  cierre: CierreCaja | null;
}

// ── Recetas ──
export interface Medicamento {
  id: number; nombre: string; concentracion: string; forma: string; via: string; dosis: string; frecuencia: string;
  duracion: string; cantidad: string; indicaciones: string; grupo: string; alergeno: string | null; activo: boolean;
}
export interface ItemReceta {
  medicamentoId: number | null; nombre: string; concentracion: string; forma: string; via: string;
  dosis: string; frecuencia: string; duracion: string; cantidad: string; indicaciones: string;
}
export interface RecetaResumen {
  id: number; pacienteId: number; atencionId: number | null; diagnostico: string; items: ItemReceta[];
  indicaciones: string; creadoEn: string; doctor: { id: number; nombre: string };
}
export interface Receta extends Omit<RecetaResumen, 'doctor'> {
  paciente: { id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; alergias: string | null; telefono: string | null; hc: string };
  doctor: { id: number; nombre: string; especialidad: string | null; cop: string | null; color: string };
  sede: Sede;
}

// ── Consentimientos informados ──
export type TipoConsentimiento = 'general' | 'especifico';
export type RiesgoConsentimiento = 'bajo' | 'medio' | 'alto';
export interface PlantillaConsentimiento {
  id: number; nombre: string; tipo: TipoConsentimiento; riesgo: RiesgoConsentimiento; procedimiento: string;
  riesgos: string[]; texto: string; procedimientoIds: number[]; activo: boolean;
}
export interface Representante { nombre: string; dni: string; parentesco: string }
export interface ConsentimientoResumen {
  id: number; pacienteId: number; plantillaId: number | null; titulo: string; tipo: TipoConsentimiento; riesgo: RiesgoConsentimiento;
  diagnostico: string; procedimiento: string; riesgos: string[]; representante: Representante | null;
  firmadoEn: string | null; revocadoEn: string | null; revocadoPor: string | null; creadoEn: string;
  conFirma: boolean; conFoto: boolean; doctor: { id: number; nombre: string };
}
export interface Consentimiento extends Omit<ConsentimientoResumen, 'doctor' | 'conFirma' | 'conFoto'> {
  texto: string; firma: string | null; foto: string | null;
  paciente: { id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null; telefono: string | null; email: string | null; direccion: string | null; hc: string };
  doctor: { id: number; nombre: string; especialidad: string | null; cop: string | null };
  sede: Sede;
}

// ── Panel de pacientes ──
export type SegmentoPacientes = 'todos' | 'deuda' | 'tratamiento' | 'sin_cita' | 'inactivos' | 'cumple' | 'nuevos';
export type OrdenPacientes = 'nombre' | 'ultima' | 'proxima' | 'saldo' | 'avance' | 'creado' | 'edad';
export interface FilaPaciente {
  id: number; hc: string; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; dniVerificado: boolean;
  telefono: string | null; fechaNacimiento: string | null; sexo: string | null; alergias: string | null; creadoEn: string;
  edad: number | null; ultimaVisita: string | null; visitas: number;
  proximaCita: { id: number; inicio: string; doctor: string } | null;
  doctor: { id: number; nombre: string; color: string } | null;
  tratamientos: { hechos: number; pendientes: number; total: number };
  totalPlan: number; saldo: number; consentimientosPendientes: number;
}
export interface PanelPacientes {
  total: number; pagina: number; porPagina: number;
  conteos: Record<SegmentoPacientes, number>;
  resumen: { deuda: number; conCitaProxima: number };
  filas: FilaPaciente[];
  doctores: { id: number; nombre: string; color: string }[];
}

// ── Reportes ──
export interface Reporte {
  desde: string; hasta: string; agrupado: 'dia' | 'mes';
  ingresos: {
    total: number; anterior: number; variacion: number | null; egresos: number | null; neto: number | null;
    pagos: number; pacientesQuePagaron: number; ticketPromedio: number | null;
    serie: { periodo: string; ingresos: number; egresos: number; nuevos: number }[];
    porMetodo: { metodo: MetodoPago; total: number; pagos: number }[];
    porDoctor: { id: number | null; nombre: string; color: string; total: number; pagos: number }[];
  };
  tratamientos: {
    realizados: number; monto: number;
    ranking: { nombre: string; categoria: string; veces: number; monto: number; pacientes: number }[];
    porCategoria: { categoria: string; veces: number; monto: number }[];
    presupuestado: { items: number; monto: number; hechos: number; montoHecho: number; pacientes: number };
    abandonados: { pacientes: number; monto: number };
  };
  pacientes: {
    atendidos: number; atenciones: number; nuevos: number; primeraVez: number; regresaron: number; promedioVisitas: number;
    frecuencia: { etiqueta: string; pacientes: number }[];
    edades: { etiqueta: string; pacientes: number }[]; sinEdad: number;
    fuentes: { fuente: string; pacientes: number }[];
    sexo: { femenino: number; masculino: number; otro: number };
  };
  agenda: {
    total: number; estados: Partial<Record<EstadoCita, number>>; asistencia: number | null;
    porDia: { dia: number; total: number }[]; porHora: { hora: number; total: number }[];
    porDoctor: { id: number; nombre: string; color: string; citas: number; atendidas: number; faltas: number; horas: number }[];
  };
}
export interface PorCobrar {
  total: number; pacientes: number;
  tramos: { clave: string; etiqueta: string; pacientes: number; monto: number }[];
  deudores: {
    id: number; hc: string; nombres: string; apellidos: string; telefono: string | null; saldo: number;
    debeDesde: string | null; dias: number; cargosSinPagar: number; ultimaVisita: string | null;
    proximaCita: { id: number; inicio: string; doctor: string } | null;
    doctor: { id: number; nombre: string; color: string } | null;
    cuotaVencida: { numero: number; falta: number; vence: string } | null;
  }[];
}

// ── Pendientes del Inicio ──
export interface Pendientes {
  porConfirmar: { id: number; inicio: string; pacienteId: number; nombre: string; telefono: string | null; doctor: string; enviado: boolean }[];
  pidenOtraFecha: { id: number; inicio: string; pacienteId: number; nombre: string; telefono: string | null; solicitud: string | null }[];
  cobrarHoy: { id: number; nombre: string; saldo: number; inicio: string }[];
  sinCita: { total: number; lista: { id: number; nombre: string; telefono: string | null; pendientes: number; ultimaVisita: string | null }[] };
  cumpleanos: { id: number; nombre: string; telefono: string | null; edad: number }[];
  proximas: { id: number; inicio: string; fin: string; pacienteId: number; nombre: string; motivo: string; estado: EstadoCita; doctor: string; color: string }[];
  cajaSinCerrar: { fecha: string; movimientos: number }[];
}

// ── Bloqueos de horario ──
export interface Bloqueo { id: number; sedeId: number; doctorId: number | null; inicio: string; fin: string; motivo: string }
