import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { FECHA_RE, hoyLima } from '../common/fechas';
import { ZodPipe } from '../common/zod.pipe';
import { ReportesService } from './reportes.service';

const filtrosDto = z.object({
  desde: z.string().regex(FECHA_RE).optional(),
  hasta: z.string().regex(FECHA_RE).optional(),
  doctorId: z.coerce.number().int().positive().optional(),
});

@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  /** Ingresos, tratamientos, pacientes y agenda de un periodo (máximo dos años). */
  @Roles('admin', 'doctor')
  @Get()
  general(@Usuario() u: UsuarioSesion, @Query(new ZodPipe(filtrosDto)) f: z.infer<typeof filtrosDto>) {
    const hasta = f.hasta ?? hoyLima();
    const desde = f.desde ?? `${hasta.slice(0, 8)}01`;
    if (desde > hasta) throw new BadRequestException('La fecha "desde" no puede ser posterior a "hasta"');
    if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 > 731) throw new BadRequestException('Elige un rango de hasta dos años');
    return this.reportes.general(desde, hasta, u.sedeId, f.doctorId ?? null);
  }

  /** Quién debe, cuánto y desde cuándo. */
  @Roles('admin', 'doctor', 'recepcion')
  @Get('por-cobrar')
  porCobrar() {
    return this.reportes.porCobrar();
  }
}
