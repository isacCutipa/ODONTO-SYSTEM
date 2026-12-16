import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { FECHA_RE } from '../common/fechas';
import { pagoDto } from '../cuenta/cuenta.dto';
import { CuentaService } from '../cuenta/cuenta.service';
import { PlanService } from './plan.service';

const editarDto = z.object({
  sesion: z.number().int().min(1).max(50).nullish(),
  precio: z.number().min(0).max(99999).optional(),
  descripcion: z.string().trim().min(2).max(200).optional(),
  pieza: z.string().trim().max(20).nullish(),
});
const agregarDto = z.object({
  procedimientoId: z.number().int().positive().nullish(),
  descripcion: z.string().trim().min(2, 'Escribe qué se hará').max(200),
  pieza: z.string().trim().max(20).nullish(),
  precio: z.number().min(0, 'El precio no puede ser negativo').max(99999),
  sesion: z.number().int().min(1).max(50).nullish(),
});
const descuentoDto = z.object({
  monto: z.number().positive().max(99999).nullish(),
  porcentaje: z.number().positive().max(100).nullish(),
  motivo: z.string().trim().max(200).nullish(),
}).refine((d) => d.monto || d.porcentaje, 'Indica el monto o el porcentaje');
const cuotasDto = z.object({
  cuotas: z.array(z.object({
    monto: z.number().positive('Cada cuota debe ser mayor a cero').max(99999),
    vence: z.string().regex(FECHA_RE, 'Fecha inválida'),
    nota: z.string().trim().max(100).nullish(),
  })).max(60),
});

@Controller('pacientes/:pacienteId')
export class PlanController {
  constructor(private readonly plan: PlanService, private readonly cuenta: CuentaService) {}

  @Get('plan')
  obtener(@Param('pacienteId', ParseIntPipe) id: number) {
    return this.plan.obtener(id);
  }

  @Roles('admin', 'doctor')
  @Post('plan/desde-odontograma')
  desdeOdontograma(@Param('pacienteId', ParseIntPipe) id: number) {
    return this.plan.desdeOdontograma(id);
  }

  @Post('plan/repartir')
  repartir(@Param('pacienteId', ParseIntPipe) id: number) {
    return this.plan.repartir(id);
  }

  /** Agrega un procedimiento a mano (del catálogo o escrito libre), con su precio y sesión. */
  @Roles('admin', 'doctor')
  @Post('plan')
  agregar(@Param('pacienteId', ParseIntPipe) id: number, @Body(new ZodPipe(agregarDto)) dto: z.infer<typeof agregarDto>) {
    return this.plan.agregarManual(id, dto);
  }

  @Patch('plan/:tratamientoId')
  async editar(
    @Param('pacienteId', ParseIntPipe) id: number, @Param('tratamientoId', ParseIntPipe) tid: number,
    @Body(new ZodPipe(editarDto)) dto: z.infer<typeof editarDto>, @Usuario() u: UsuarioSesion,
  ) {
    if (dto.sesion !== undefined) await this.plan.moverASesion(id, tid, dto.sesion ?? null);
    // El precio y la descripción solo los cambia el doctor o la administración
    if ((dto.precio !== undefined || dto.descripcion || dto.pieza !== undefined) && u.rol !== 'recepcion') await this.plan.editar(id, tid, dto);
    return this.plan.obtener(id);
  }

  @Roles('admin', 'doctor')
  @Delete('plan/:tratamientoId')
  quitar(@Param('pacienteId', ParseIntPipe) id: number, @Param('tratamientoId', ParseIntPipe) tid: number) {
    return this.plan.quitar(id, tid);
  }

  // ── Cuenta: pagos, descuentos y cuotas ──
  /** Estado de cuenta: cargos, pagos y descuentos con el saldo después de cada uno. */
  @Get('estado-cuenta')
  estadoCuenta(@Param('pacienteId', ParseIntPipe) id: number) {
    return this.cuenta.estadoCuenta(id);
  }

  @Post('pagos')
  async pagar(@Param('pacienteId', ParseIntPipe) id: number, @Body(new ZodPipe(pagoDto)) dto: z.infer<typeof pagoDto>, @Usuario() u: UsuarioSesion) {
    await this.cuenta.pagar(id, dto, { sedeId: u.sedeId, doctorId: null, atencionId: null, conceptoPorDefecto: 'Pago a cuenta del tratamiento' }, u);
    return this.plan.obtener(id);
  }

  @Roles('admin', 'doctor')
  @Post('descuentos')
  async descuento(@Param('pacienteId', ParseIntPipe) id: number, @Body(new ZodPipe(descuentoDto)) dto: z.infer<typeof descuentoDto>, @Usuario() u: UsuarioSesion) {
    await this.cuenta.descuentoPlan(id, dto, u);
    return this.plan.obtener(id);
  }

  @Roles('admin', 'doctor')
  @Delete('descuentos/:descuentoId')
  async quitarDescuento(@Param('pacienteId', ParseIntPipe) id: number, @Param('descuentoId', ParseIntPipe) did: number) {
    await this.cuenta.quitarDescuento(id, did);
    return this.plan.obtener(id);
  }

  @Put('cuotas')
  async cuotas(@Param('pacienteId', ParseIntPipe) id: number, @Body(new ZodPipe(cuotasDto)) dto: z.infer<typeof cuotasDto>) {
    await this.cuenta.guardarCuotas(id, dto.cuotas);
    return this.plan.obtener(id);
  }
}
