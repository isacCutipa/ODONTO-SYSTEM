import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api } from './api';
import type {
  Bloqueo, CierreCaja, Atencion, AtencionResumen, Consentimiento, ConsentimientoResumen, PlantillaConsentimiento, AtencionEnCurso, Caja, Cita, Cuenta, EstadoCuenta, HistorialCaja, PagosPaciente, Doctor, EstadoDni, Evolucion, Medicamento, Paciente, PacienteResumen, PanelPacientes, Pendientes, PorCobrar, Reporte, Plan, Procedimiento, ProcedimientoCatalogo, Receta, RecetaResumen, Recordatorio, Resumen, Sede, UsuarioClinica,
} from './tipos';
import type { Instantanea, Pieza, Protesis } from '../features/odontograma/modelo';

/**
 * Todas las consultas en un solo lugar: así las pantallas y la precarga
 * (al pasar el mouse por el menú o por un paciente) comparten la misma caché.
 */
export const consultas = {
  resumen: () => queryOptions({ queryKey: ['resumen'], queryFn: () => api<Resumen>('/resumen') }),
  pendientes: () => queryOptions({ queryKey: ['resumen', 'pendientes'], queryFn: () => api<Pendientes>('/pendientes'), staleTime: 30_000 }),
  citasHoy: () => queryOptions({ queryKey: ['citas', 'hoy'], queryFn: () => api<Cita[]>('/citas') }),
  doctores: () => queryOptions({ queryKey: ['doctores'], queryFn: () => api<Doctor[]>('/doctores'), staleTime: 5 * 60_000 }),
  citasDia: (dia: string, sedeId: number | 'todas') => queryOptions({
    queryKey: ['citas', dia, sedeId],
    queryFn: () => api<Cita[]>(`/citas?fecha=${dia}&sedeId=${sedeId}`),
    placeholderData: keepPreviousData, // al cambiar de día no aparece el "Cargando…"
  }),
  pacientes: (q: string) => queryOptions({
    queryKey: ['pacientes', q],
    queryFn: () => api<PacienteResumen[]>(`/pacientes?q=${encodeURIComponent(q)}`),
    placeholderData: keepPreviousData,
  }),
  /** Panel de pacientes: `filtros` va tal cual en la dirección (ya sin valores vacíos). */
  panelPacientes: (filtros: string) => queryOptions({
    queryKey: ['pacientes', 'panel', filtros],
    queryFn: () => api<PanelPacientes>(`/pacientes/panel?${filtros}`),
    staleTime: 15_000, // el saldo y las citas cambian seguido
    placeholderData: keepPreviousData,
  }),
  reporte: (desde: string, hasta: string, doctorId: number | null) => queryOptions({
    queryKey: ['reportes', desde, hasta, doctorId],
    queryFn: () => api<Reporte>(`/reportes?desde=${desde}&hasta=${hasta}${doctorId ? `&doctorId=${doctorId}` : ''}`),
    placeholderData: keepPreviousData,
  }),
  porCobrar: () => queryOptions({ queryKey: ['reportes', 'por-cobrar'], queryFn: () => api<PorCobrar>('/reportes/por-cobrar') }),
  catalogo: () => queryOptions({ queryKey: ['catalogo'], queryFn: () => api<ProcedimientoCatalogo[]>('/catalogo') }),
  usuarios: () => queryOptions({ queryKey: ['usuarios'], queryFn: () => api<UsuarioClinica[]>('/usuarios') }),
  clinica: () => queryOptions({ queryKey: ['clinica'], queryFn: () => api<Sede>('/clinica') }),
  perfil: () => queryOptions({ queryKey: ['perfil'], queryFn: () => api<UsuarioClinica>('/perfil') }),
  medicamentos: () => queryOptions({ queryKey: ['medicamentos'], queryFn: () => api<Medicamento[]>('/medicamentos'), staleTime: 5 * 60_000 }),
  recetas: (pacienteId: number) => queryOptions({ queryKey: ['recetas', pacienteId], queryFn: () => api<RecetaResumen[]>(`/pacientes/${pacienteId}/recetas`) }),
  plantillasConsentimiento: () => queryOptions({ queryKey: ['plantillas-consentimiento'], queryFn: () => api<PlantillaConsentimiento[]>('/consentimientos/plantillas'), staleTime: 5 * 60_000 }),
  consentimientos: (pacienteId: number) => queryOptions({ queryKey: ['consentimientos', pacienteId], queryFn: () => api<ConsentimientoResumen[]>(`/pacientes/${pacienteId}/consentimientos`) }),
  consentimiento: (id: number) => queryOptions({ queryKey: ['consentimiento', id], queryFn: () => api<Consentimiento>(`/consentimientos/${id}`) }),
  receta: (id: number) => queryOptions({ queryKey: ['receta', id], queryFn: () => api<Receta>(`/recetas/${id}`) }),
  evoluciones: (pacienteId: number) => queryOptions({ queryKey: ['evoluciones', pacienteId], queryFn: () => api<Evolucion[]>(`/pacientes/${pacienteId}/evoluciones`) }),
  plan: (id: number) => queryOptions({ queryKey: ['plan', id], queryFn: () => api<Plan>(`/pacientes/${id}/plan`) }),
  paciente: (id: number) => queryOptions({ queryKey: ['paciente', id], queryFn: () => api<Paciente>(`/pacientes/${id}`) }),
  odontograma: (id: number) => queryOptions({ queryKey: ['odontograma', id], queryFn: () => api<Pieza[]>(`/pacientes/${id}/odontograma`) }),
  estadoDni: () => queryOptions({ queryKey: ['dni-estado'], queryFn: () => api<EstadoDni>('/dni/estado') }),
  especificaciones: (id: number) => queryOptions({ queryKey: ['odontograma-especificaciones', id], queryFn: () => api<{ texto: string }>(`/pacientes/${id}/odontograma/especificaciones`) }),
  protesis: (id: number) => queryOptions({ queryKey: ['protesis', id], queryFn: () => api<Protesis[]>(`/pacientes/${id}/odontograma/protesis`) }),
  instantaneas: (id: number) => queryOptions({ queryKey: ['instantaneas', id], queryFn: () => api<Instantanea[]>(`/pacientes/${id}/odontograma/instantaneas`) }),
  atencionesPaciente: (id: number) => queryOptions({
    queryKey: ['atenciones', id],
    queryFn: () => api<{ cuenta: Cuenta; atenciones: AtencionResumen[] }>(`/pacientes/${id}/atenciones`),
  }),
  atencion: (id: number) => queryOptions({ queryKey: ['atencion', id], queryFn: () => api<Atencion>(`/atenciones/${id}`) }),
  procedimientos: () => queryOptions({ queryKey: ['procedimientos'], queryFn: () => api<Procedimiento[]>('/procedimientos'), staleTime: 10 * 60_000 }),
  caja: () => queryOptions({ queryKey: ['caja'], queryFn: () => api<Caja>('/caja') }),
  cajaDia: (fecha: string) => queryOptions({ queryKey: ['caja', 'dia', fecha], queryFn: () => api<Caja>(`/caja?fecha=${fecha}`) }),
  cierresCaja: (desde: string, hasta: string) => queryOptions({
    queryKey: ['caja', 'cierres', desde, hasta], queryFn: () => api<CierreCaja[]>(`/caja/cierres?desde=${desde}&hasta=${hasta}`),
  }),
  historialCaja: (desde: string, hasta: string) => queryOptions({
    queryKey: ['caja', 'historial', desde, hasta],
    queryFn: () => api<HistorialCaja>(`/caja/historial?desde=${desde}&hasta=${hasta}`),
    placeholderData: keepPreviousData,
  }),
  atencionesEnCurso: () => queryOptions({
    queryKey: ['atencion', 'en-curso'], queryFn: () => api<AtencionEnCurso[]>('/atenciones/en-curso'),
    refetchInterval: 30_000, staleTime: 10_000,
  }),
  estadoCuenta: (id: number) => queryOptions({ queryKey: ['plan', id, 'estado-cuenta'], queryFn: () => api<EstadoCuenta>(`/pacientes/${id}/estado-cuenta`), staleTime: 0 }),
  pagosPaciente: (id: number) => queryOptions({ queryKey: ['caja', 'paciente', id], queryFn: () => api<PagosPaciente>(`/caja/paciente/${id}`) }),
  citasSemana: (desde: string, sedeId: number | 'todas') => queryOptions({
    queryKey: ['citas', 'semana', desde, sedeId],
    queryFn: () => api<Cita[]>(`/citas/semana?desde=${desde}&sedeId=${sedeId}`),
    placeholderData: keepPreviousData,
  }),
  bloqueos: (desde: string, hasta: string) => queryOptions({
    queryKey: ['citas', 'bloqueos', desde, hasta],
    queryFn: () => api<Bloqueo[]>(`/bloqueos?desde=${desde}&hasta=${hasta}`),
    placeholderData: keepPreviousData,
  }),
  citasMes: (mes: string, sedeId: number | 'todas') => queryOptions({
    queryKey: ['citas', 'mes', mes, sedeId],
    queryFn: () => api<Record<string, number>>(`/citas/mes?mes=${mes}&sedeId=${sedeId}`),
    placeholderData: keepPreviousData,
  }),
  recordatorios: (dia: string) => queryOptions({
    queryKey: ['recordatorios', dia],
    queryFn: () => api<Recordatorio[]>(`/recordatorios?fecha=${dia}`),
    placeholderData: keepPreviousData,
  }),
};
