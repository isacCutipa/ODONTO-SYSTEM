import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Publico, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { FECHA_RE, hoyLima } from '../common/fechas';
import { ZodPipe } from '../common/zod.pipe';
import { AgendaService } from './agenda.service';

const citaDto = z.object({
  pacienteId: z.number().int().positive(),
  doctorId: z.number().int().positive(),
  sedeId: z.number().int().positive().optional(), // con una sola sede, la de la sesión
  inicio: z.iso.datetime({ offset: true, message: 'Fecha y hora inválidas' }),
  duracionMin: z.number().int().min(15).max(240).default(30),
  motivo: z.string().trim().min(3, 'Indica el motivo').max(200),
  tratamientoIds: z.array(z.number().int().positive()).max(30).default([]),
  forzar: z.boolean().optional(), // agendar aunque esté fuera del horario (después del aviso)
});
const estadoDto = z.object({
  estado: z.enum(['pendiente', 'confirmada', 'cancelada', 'reprogramar', 'no_asistio']),
  nota: z.string().trim().max(300).optional(),
});
const reprogramarDto = z.object({
  doctorId: z.number().int().positive(),
  inicio: z.iso.datetime({ offset: true, message: 'Fecha y hora inválidas' }),
  duracionMin: z.number().int().min(15).max(240),
  forzar: z.boolean().optional(),
});
const bloqueoDto = z.object({
  doctorId: z.number().int().positive().nullable(), // null = toda la clínica
  inicio: z.iso.datetime({ offset: true, message: 'Fecha y hora inválidas' }),
  fin: z.iso.datetime({ offset: true, message: 'Fecha y hora inválidas' }),
  motivo: z.string().trim().max(120).default(''),
});
const respuestaDto = z.object({
  respuesta: z.enum(['confirmar', 'reprogramar', 'cancelar']),
  nota: z.string().trim().max(300).optional(),
});

/** "todas" = sin filtro; vacío = la sede de la sesión. */
function sedeDe(valor: string | undefined, u: UsuarioSesion): number | undefined {
  if (valor === 'todas') return undefined;
  return valor ? Number(valor) : u.sedeId;
}
const fechaDe = (f?: string) => (f && FECHA_RE.test(f) ? f : hoyLima());

const ampliarDto = z.object({
  tratamientoIds: z.array(z.number().int().positive()).max(30),
  duracionMin: z.number().int().min(5).max(480),
});

@Controller()
export class AgendaController {
  constructor(private readonly agenda: AgendaService) {}

  @Get('citas')
  citas(@Usuario() u: UsuarioSesion, @Query('fecha') fecha?: string, @Query('sedeId') sedeId?: string) {
    return this.agenda.delDia(fechaDe(fecha), sedeDe(sedeId, u));
  }

  /** Citas de 7 días desde `desde` (vista semanal). */
  @Get('citas/semana')
  semana(@Usuario() u: UsuarioSesion, @Query('desde') desde?: string, @Query('sedeId') sedeId?: string) {
    return this.agenda.semana(fechaDe(desde), sedeDe(sedeId, u));
  }

  // ── Bloqueos: almuerzo, vacaciones, congreso… ──
  @Get('bloqueos')
  bloqueos(@Usuario() u: UsuarioSesion, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    const d = fechaDe(desde);
    return this.agenda.listarBloqueos(d, hasta && FECHA_RE.test(hasta) ? hasta : d, u.sedeId);
  }

  @Post('bloqueos')
  bloquear(@Body(new ZodPipe(bloqueoDto)) dto: z.infer<typeof bloqueoDto>, @Usuario() u: UsuarioSesion) {
    return this.agenda.bloquear(dto, u.sedeId, u.id);
  }

  @Delete('bloqueos/:id')
  @HttpCode(204)
  async quitarBloqueo(@Param('id', ParseIntPipe) id: number, @Usuario() u: UsuarioSesion) {
    await this.agenda.quitarBloqueo(id, u.sedeId);
  }

  /** { 'AAAA-MM-DD': número de citas } de un mes, para marcar el calendario. */
  @Get('citas/mes')
  citasMes(@Usuario() u: UsuarioSesion, @Query('mes') mes?: string, @Query('sedeId') sedeId?: string) {
    const m = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : hoyLima().slice(0, 7);
    return this.agenda.conteoMes(m, sedeDe(sedeId, u));
  }

  @Post('citas')
  crear(@Body(new ZodPipe(citaDto)) dto: z.infer<typeof citaDto>, @Usuario() u: UsuarioSesion) {
    return this.agenda.crear({ ...dto, sedeId: dto.sedeId ?? u.sedeId, por: u.nombre });
  }

  // Recepción, doctores y admin pueden cambiar el estado; queda en el historial quién lo hizo
  @Patch('citas/:id/estado')
  estado(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(estadoDto)) dto: z.infer<typeof estadoDto>, @Usuario() u: UsuarioSesion) {
    return this.agenda.cambiarEstado(id, dto.estado, u.nombre, dto.nota);
  }

  @Patch('citas/:id/reprogramar')
  reprogramar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(reprogramarDto)) dto: z.infer<typeof reprogramarDto>, @Usuario() u: UsuarioSesion) {
    return this.agenda.reprogramar(id, dto, u.nombre);
  }

  /** Suma procedimientos a una cita agendada y la alarga si hace falta. */
  @Patch('citas/:id/ampliar')
  ampliar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(ampliarDto)) dto: z.infer<typeof ampliarDto>, @Usuario() u: UsuarioSesion) {
    return this.agenda.ampliar(id, dto, u.nombre);
  }

  @Get('recordatorios')
  recordatorios(@Usuario() u: UsuarioSesion, @Query('fecha') fecha?: string, @Query('sedeId') sedeId?: string) {
    return this.agenda.recordatorios(fechaDe(fecha), sedeDe(sedeId, u));
  }

  @Post('recordatorios/:id/enviado')
  @HttpCode(200)
  enviado(@Param('id', ParseIntPipe) id: number) {
    return this.agenda.marcarEnviado(id);
  }

  // ── Rutas públicas del enlace que recibe el paciente ──
  @Publico()
  @Get('publico/citas/:token')
  publica(@Param('token') token: string) {
    return this.agenda.publica(token);
  }

  @Publico()
  @Post('publico/citas/:token')
  @HttpCode(200)
  responder(@Param('token') token: string, @Body(new ZodPipe(respuestaDto)) dto: z.infer<typeof respuestaDto>) {
    return this.agenda.responder(token, dto);
  }
}
