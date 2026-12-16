import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { FECHA_RE, hoyLima } from '../common/fechas';
import { ZodPipe } from '../common/zod.pipe';
import { CajaService } from './caja.service';

const movimientoDto = z.object({
  tipo: z.enum(['ingreso', 'egreso']),
  concepto: z.string().trim().min(3, 'Indica el concepto').max(200),
  monto: z.number().positive('El monto debe ser mayor a cero').max(99999),
  metodo: z.enum(['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia']),
  pacienteId: z.number().int().positive().nullish(),
  doctorId: z.number().int().positive().nullish(),
});

const cierreDto = z.object({
  fecha: z.string().regex(FECHA_RE).optional(),
  contado: z.number().min(0).max(999999),
  nota: z.string().trim().max(300).nullish(),
});

// La caja la manejan administración y recepción
@Roles('admin', 'recepcion')
@Controller('caja')
export class CajaController {
  constructor(private readonly caja: CajaService) {}

  @Get()
  delDia(@Usuario() u: UsuarioSesion, @Query('fecha') fecha?: string) {
    return this.caja.delDia(fecha && FECHA_RE.test(fecha) ? fecha : hoyLima(), u.sedeId);
  }

  /** Historial de pagos entre dos fechas (máximo un año). */
  @Get('historial')
  historial(@Usuario() u: UsuarioSesion, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    const h = hasta && FECHA_RE.test(hasta) ? hasta : hoyLima();
    const d = desde && FECHA_RE.test(desde) ? desde : `${h.slice(0, 8)}01`;
    if (d > h) throw new BadRequestException('La fecha "desde" no puede ser posterior a "hasta"');
    if ((Date.parse(h) - Date.parse(d)) / 86_400_000 > 366) throw new BadRequestException('Elige un rango de hasta un año');
    return this.caja.historial(d, h, u.sedeId);
  }

  /** Cierre de caja de un día: efectivo contado contra el del sistema. */
  @Post('cierre')
  cerrar(@Body(new ZodPipe(cierreDto)) dto: z.infer<typeof cierreDto>, @Usuario() u: UsuarioSesion) {
    return this.caja.cerrar(dto.fecha ?? hoyLima(), dto, u);
  }

  @Get('cierres')
  cierres(@Usuario() u: UsuarioSesion, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    const h = hasta && FECHA_RE.test(hasta) ? hasta : hoyLima();
    return this.caja.cierres(desde && FECHA_RE.test(desde) ? desde : `${h.slice(0, 8)}01`, h, u.sedeId);
  }

  /** Pagos de un paciente: también los ve el doctor desde la ficha. */
  @Roles('admin', 'recepcion', 'doctor')
  @Get('paciente/:id')
  delPaciente(@Param('id', ParseIntPipe) id: number) {
    return this.caja.delPaciente(id);
  }

  @Post()
  registrar(@Body(new ZodPipe(movimientoDto)) dto: z.infer<typeof movimientoDto>, @Usuario() u: UsuarioSesion) {
    return this.caja.registrar(dto, u.sedeId, u.id);
  }
}
