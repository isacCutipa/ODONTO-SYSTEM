import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { FECHA_RE } from '../common/fechas';
import { ZodPipe } from '../common/zod.pipe';
import { FiltrosPanel, PacientesService } from './pacientes.service';

const numero = z.coerce.number().int().min(0).max(100000).optional();
const panelDto = z.object({
  q: z.string().max(100).optional(),
  segmento: z.enum(['todos', 'deuda', 'tratamiento', 'sin_cita', 'inactivos', 'cumple', 'nuevos']).optional(),
  doctorId: numero, edadMin: numero, edadMax: numero, pagina: numero,
  sexo: z.string().max(10).optional(),
  tratamiento: z.string().max(100).optional(),
  consentimiento: z.enum(['1', '0']).optional().transform((v) => v === '1'),
  orden: z.enum(['nombre', 'ultima', 'proxima', 'saldo', 'avance', 'creado', 'edad']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  todos: z.enum(['1', '0']).optional().transform((v) => v === '1'),
});

const opcional = z.string().trim().max(300).nullish();
const TIPOS = ['DNI', 'CE', 'PASAPORTE', 'NINGUNO'] as const;
const datosPaciente = z.object({
  nombres: z.string().trim().min(2, 'Ingresa los nombres').max(100),
  apellidos: z.string().trim().min(2, 'Ingresa los apellidos').max(100),
  // DNI: 8 dígitos · carné de extranjería: 9 a 12 · pasaporte: letras y números · sin documento: vacío (bebés, por ejemplo)
  tipoDocumento: z.enum(TIPOS).optional(),
  dni: z.string().trim().toUpperCase().nullish().transform((v) => v || null),
  fuente: z.string().trim().max(60).nullish(),
  dniVerificado: z.boolean().optional(),
  fechaNacimiento: z.string().regex(FECHA_RE, 'Fecha inválida').nullish(),
  sexo: opcional, telefono: opcional, email: opcional, direccion: opcional, alergias: opcional,
  anamnesis: z.record(z.string(), z.unknown()).optional(),
});
/** El número debe calzar con el tipo de documento. */
function documentoValido(d: { tipoDocumento?: (typeof TIPOS)[number]; dni?: string | null }, ctx: z.RefinementCtx) {
  const tipo = d.tipoDocumento ?? 'DNI';
  const n = d.dni ?? '';
  const mal = (mensaje: string) => ctx.addIssue({ code: 'custom', path: ['dni'], message: mensaje });
  if (tipo === 'NINGUNO') { if (n) mal('Si no tiene documento, deja el número vacío'); return; }
  if (!n) return mal('Ingresa el número de documento');
  if (tipo === 'DNI' && !/^\d{8}$/.test(n)) mal('El DNI debe tener 8 dígitos');
  if (tipo === 'CE' && !/^\d{9,12}$/.test(n)) mal('El carné de extranjería tiene de 9 a 12 dígitos');
  if (tipo === 'PASAPORTE' && !/^[A-Z0-9]{6,15}$/.test(n)) mal('El pasaporte tiene de 6 a 15 letras o números');
}
const pacienteDto = datosPaciente.superRefine(documentoValido);
const edicionDto = datosPaciente.partial().superRefine((d, ctx) => { if (d.tipoDocumento || d.dni !== undefined) documentoValido(d, ctx); });

@Controller()
export class PacientesController {
  constructor(private readonly pacientes: PacientesService) {}

  @Get('pacientes')
  listar(@Query('q') q?: string) {
    return this.pacientes.listar(q);
  }

  /** Listado con filtros, pestañas rápidas y datos de cada paciente (última visita, saldo, avance…). */
  @Get('pacientes/panel')
  panel(@Query(new ZodPipe(panelDto)) f: z.infer<typeof panelDto>) {
    return this.pacientes.panel(f as FiltrosPanel);
  }

  @Get('pacientes/:id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.pacientes.obtener(id);
  }

  @Post('pacientes')
  crear(@Body(new ZodPipe(pacienteDto)) dto: z.infer<typeof pacienteDto>) {
    return this.pacientes.crear(dto);
  }

  @Patch('pacientes/:id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(edicionDto)) dto: Partial<z.infer<typeof pacienteDto>>,
  ) {
    return this.pacientes.actualizar(id, dto);
  }
}
