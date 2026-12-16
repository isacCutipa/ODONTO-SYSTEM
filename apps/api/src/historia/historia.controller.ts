import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { HistoriaService } from './historia.service';
import { OdontogramaService } from './odontograma.service';

const marca = z.enum(['caries', 'restauracion']);
const piezaDto = z.object({
  caras: z.strictObject({
    v: marca.optional(), l: marca.optional(), m: marca.optional(), d: marca.optional(), o: marca.optional(),
  }),
  estado: z.enum(['extraccion', 'ausente', 'corona', 'endodoncia', 'implante']).nullable(),
  nota: z.string().max(500).nullish(),
  siglas: z.array(z.object({ texto: z.string().trim().min(1).max(6), color: z.enum(['rojo', 'azul']) })).max(2).optional(),
});
const fdi = z.number().int().min(11).max(85);
const protesisDto = z.object({ inicio: fdi, fin: fdi, estado: z.enum(['bueno', 'malo']) });
const estadoProtesisDto = z.object({ estado: z.enum(['bueno', 'malo']) });
const evolucionDto = z.object({
  pieza: z.string().trim().max(40).nullish(),
  descripcion: z.string().trim().min(3, 'Describe la atención').max(2000),
});
const tratamientoDto = z.object({
  procedimientoId: z.number().int().positive().nullish(),
  caras: z.array(z.enum(['v', 'l', 'm', 'd', 'o'])).max(5).default([]),
  pieza: z.string().trim().max(40).nullish(),
  descripcion: z.string().trim().min(3, 'Describe el tratamiento').max(200),
  fase: z.number().int().min(1).max(9).default(1),
  precio: z.number().min(0).max(99999),
});
/** ?atencion=ID cuando el cambio se hace dentro de una atención */
const idAtencion = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

const estadoDto = z.object({ estado: z.enum(['pendiente', 'en_proceso', 'completado']) });

@Controller('pacientes/:pacienteId')
export class HistoriaController {
  constructor(private readonly odontograma: OdontogramaService, private readonly historia: HistoriaService) {}

  // ── Odontograma ──
  @Get('odontograma')
  verOdontograma(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.odontograma.obtener(pacienteId);
  }

  @Get('odontograma/instantaneas')
  instantaneas(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.odontograma.instantaneas(pacienteId);
  }

  // Primera visita: lo que el doctor encontró queda guardado como odontograma inicial
  @Roles('admin', 'doctor')
  @Post('odontograma/inicial')
  @HttpCode(200)
  marcarInicial(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Body(new ZodPipe(z.object({ atencionId: z.number().int().positive() }))) dto: { atencionId: number },
  ) {
    return this.odontograma.marcarInicial(pacienteId, dto.atencionId);
  }

  @Get('odontograma/especificaciones')
  especificaciones(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.odontograma.especificaciones(pacienteId);
  }

  @Roles('admin', 'doctor')
  @Put('odontograma/especificaciones')
  guardarEspecificaciones(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Body(new ZodPipe(z.object({ texto: z.string().max(2000) }))) dto: { texto: string },
  ) {
    return this.odontograma.guardarEspecificaciones(pacienteId, dto.texto);
  }

  @Get('odontograma/historial')
  historialOdontograma(@Param('pacienteId', ParseIntPipe) pacienteId: number, @Query('pieza') pieza?: string) {
    return this.odontograma.historial(pacienteId, pieza ? Number(pieza) : undefined);
  }

  // Solo el personal clínico puede modificar el odontograma
  @Roles('admin', 'doctor')
  @Put('odontograma/:pieza')
  guardarPieza(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Param('pieza', ParseIntPipe) pieza: number,
    @Body(new ZodPipe(piezaDto)) dto: z.infer<typeof piezaDto>,
    @Usuario() u: UsuarioSesion,
    @Query('atencion') atencion?: string,
  ) {
    return this.odontograma.guardarPieza(pacienteId, pieza, dto, u.id, idAtencion(atencion));
  }

  // ── Prótesis parcial fija ──
  @Get('odontograma/protesis')
  protesis(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.odontograma.protesis(pacienteId);
  }

  @Roles('admin', 'doctor')
  @Post('odontograma/protesis')
  crearProtesis(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Body(new ZodPipe(protesisDto)) dto: z.infer<typeof protesisDto>,
    @Usuario() u: UsuarioSesion,
    @Query('atencion') atencion?: string,
  ) {
    return this.odontograma.crearProtesis(pacienteId, dto, u.id, idAtencion(atencion));
  }

  @Roles('admin', 'doctor')
  @Patch('odontograma/protesis/:id')
  estadoProtesis(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(estadoProtesisDto)) dto: z.infer<typeof estadoProtesisDto>,
    @Usuario() u: UsuarioSesion,
    @Query('atencion') atencion?: string,
  ) {
    return this.odontograma.cambiarEstadoProtesis(pacienteId, id, dto.estado, u.id, idAtencion(atencion));
  }

  @Roles('admin', 'doctor')
  @Delete('odontograma/protesis/:id')
  eliminarProtesis(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Param('id', ParseIntPipe) id: number,
    @Usuario() u: UsuarioSesion,
    @Query('atencion') atencion?: string,
  ) {
    return this.odontograma.eliminarProtesis(pacienteId, id, u.id, idAtencion(atencion));
  }

  // ── Notas de evolución ──
  @Get('evoluciones')
  evoluciones(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.historia.evoluciones(pacienteId);
  }

  @Roles('admin', 'doctor')
  @Post('evoluciones')
  crearEvolucion(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Body(new ZodPipe(evolucionDto)) dto: z.infer<typeof evolucionDto>,
    @Usuario() u: UsuarioSesion,
  ) {
    return this.historia.crearEvolucion(pacienteId, u.id, dto);
  }

  // ── Plan de tratamiento ──
  @Get('tratamientos')
  tratamientos(@Param('pacienteId', ParseIntPipe) pacienteId: number) {
    return this.historia.tratamientos(pacienteId);
  }

  @Roles('admin', 'doctor')
  @Post('tratamientos')
  crearTratamiento(
    @Param('pacienteId', ParseIntPipe) pacienteId: number,
    @Body(new ZodPipe(tratamientoDto)) dto: z.infer<typeof tratamientoDto>,
  ) {
    return this.historia.crearTratamiento(pacienteId, dto);
  }

  @Roles('admin', 'doctor')
  @Patch('tratamientos/:id')
  estadoTratamiento(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(estadoDto)) dto: z.infer<typeof estadoDto>,
  ) {
    return this.historia.cambiarEstadoTratamiento(id, dto.estado);
  }
}
