import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { pagoDto } from '../cuenta/cuenta.dto';
import { AtencionesService } from './atenciones.service';

const abrirDto = z.object({ pacienteId: z.number().int().positive(), citaId: z.number().int().positive().nullish() });
const notaDto = z.object({ nota: z.string().max(5000).optional(), indicaciones: z.string().max(2000).optional() });
const agregarDto = z.object({
  procedimientoId: z.number().int().positive(),
  pieza: z.string().trim().max(40).nullish(),
  caras: z.array(z.enum(['v', 'l', 'm', 'd', 'o'])).max(5).default([]),
  precio: z.number().min(0).max(99999).nullish(),
  descripcion: z.string().trim().max(200).nullish(),
});

@Controller()
export class AtencionesController {
  constructor(private readonly atenciones: AtencionesService) {}

  @Get('procedimientos')
  catalogo() {
    return this.atenciones.catalogo();
  }

  @Get('pacientes/:id/atenciones')
  dePaciente(@Param('id', ParseIntPipe) id: number) {
    return this.atenciones.dePaciente(id);
  }

  // Abrir: el doctor (o admin). Recepción entra a atenciones ya abiertas para cobrar.
  @Roles('admin', 'doctor')
  @Post('atenciones')
  abrir(@Body(new ZodPipe(abrirDto)) dto: z.infer<typeof abrirDto>, @Usuario() u: UsuarioSesion) {
    return this.atenciones.abrir(dto, u);
  }

  /** Atenciones abiertas (para «Continuar atención»). Va antes de 'atenciones/:id'. */
  @Get('atenciones/en-curso')
  enCurso(@Usuario() u: UsuarioSesion) {
    return this.atenciones.enCurso(u);
  }

  @Get('atenciones/:id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.atenciones.obtener(id);
  }

  @Roles('admin', 'doctor')
  @Patch('atenciones/:id')
  nota(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(notaDto)) dto: z.infer<typeof notaDto>) {
    return this.atenciones.guardarNota(id, dto);
  }

  @Roles('admin', 'doctor')
  @Post('atenciones/:id/plan/:tratamientoId')
  realizar(@Param('id', ParseIntPipe) id: number, @Param('tratamientoId', ParseIntPipe) tratamientoId: number, @Usuario() u: UsuarioSesion) {
    return this.atenciones.realizarDelPlan(id, tratamientoId, u);
  }

  @Roles('admin', 'doctor')
  @Post('atenciones/:id/procedimientos')
  agregar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(agregarDto)) dto: z.infer<typeof agregarDto>, @Usuario() u: UsuarioSesion) {
    return this.atenciones.agregar(id, dto, u);
  }

  @Roles('admin', 'doctor')
  @Delete('atenciones/:id/procedimientos/:tratamientoId')
  deshacer(@Param('id', ParseIntPipe) id: number, @Param('tratamientoId', ParseIntPipe) tratamientoId: number) {
    return this.atenciones.deshacer(id, tratamientoId);
  }

  // El cobro lo puede hacer cualquier rol, también recepción
  @Post('atenciones/:id/pagos')
  pagar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(pagoDto)) dto: z.infer<typeof pagoDto>, @Usuario() u: UsuarioSesion) {
    return this.atenciones.pagar(id, dto, u);
  }

  @Roles('admin', 'doctor')
  @Post('atenciones/:id/cerrar')
  cerrar(@Param('id', ParseIntPipe) id: number, @Usuario() u: UsuarioSesion) {
    return this.atenciones.cerrar(id, u);
  }
}
