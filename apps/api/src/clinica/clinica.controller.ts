import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { marcaDto } from './marca';
import { Publico, Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ClinicaService } from './clinica.service';
import { PendientesService } from './pendientes.service';

@Controller()
export class ClinicaController {
  constructor(private readonly clinica: ClinicaService, private readonly pendientesSrv: PendientesService) {}

  // Pública: la pantalla de login necesita la lista de sedes
  @Publico()
  @Get('sedes')
  sedes() {
    return this.clinica.sedes();
  }

  /** Datos para la página pública: la clínica (de Configuración) y sus doctores. */
  @Publico()
  @Get('publico/web')
  web() {
    return this.clinica.web();
  }

  /** Colores y logo de la clínica: los necesitan también el login y la página pública. */
  @Publico()
  @Get('publico/marca')
  marca() {
    return this.clinica.marca();
  }

  @Roles('admin')
  @Patch('clinica/marca')
  guardarMarca(@Body(new ZodPipe(marcaDto)) dto: z.infer<typeof marcaDto>) {
    return this.clinica.guardarMarca(dto);
  }

  @Get('doctores')
  doctores(@Query('sedeId') sedeId?: string) {
    return this.clinica.doctores(sedeId ? Number(sedeId) : undefined);
  }

  /** Lo que toca hoy: por confirmar, piden otra fecha, deudores que vienen, sin cita, cumpleaños, caja sin cerrar. */
  @Get('pendientes')
  pendientes(@Usuario() u: UsuarioSesion) {
    return this.pendientesSrv.pendientes(u);
  }

  @Get('resumen')
  resumen(@Usuario() u: UsuarioSesion) {
    return this.clinica.resumen(u.sedeId);
  }
}
