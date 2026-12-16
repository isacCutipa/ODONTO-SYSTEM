import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { turnosDto } from '../common/turnos';
import { UsuariosService } from './usuarios.service';

const texto = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const clave = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(72);
const perfilDto = z.object({
  nombre: z.string().trim().min(3, 'Escribe tu nombre completo').max(100),
  email: z.email('Correo inválido'),
  telefono: texto(20),
  especialidad: texto(80),
  cop: texto(20),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido').optional(),
});
const usuarioDto = perfilDto.extend({
  rol: z.enum(['admin', 'doctor', 'recepcion']),
  esDoctor: z.boolean(),
  activo: z.boolean().optional(),
  turnos: turnosDto.optional(),
  enWeb: z.boolean().optional(),
});
const clinicaDto = z.object({
  nombre: z.string().trim().min(2).max(100),
  direccion: z.string().trim().min(3).max(200),
  telefono: texto(20),
  whatsapp: texto(20),
  email: z.email('Correo inválido').nullish().or(z.literal('').transform(() => null)),
  horario: texto(200),
  distrito: texto(100),
  ciudad: texto(60),
  mapa: z.url('Enlace inválido').nullish().or(z.literal('').transform(() => null)),
  turnos: turnosDto.optional(),
});

@Controller()
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  // ── Mi perfil (cualquier usuario con sesión) ──
  @Get('perfil')
  perfil(@Usuario() u: UsuarioSesion) {
    return this.usuarios.perfil(u.id);
  }

  @Patch('perfil')
  actualizarPerfil(@Usuario() u: UsuarioSesion, @Body(new ZodPipe(perfilDto)) dto: z.infer<typeof perfilDto>) {
    return this.usuarios.actualizarPerfil(u.id, dto);
  }

  @Post('perfil/clave')
  @HttpCode(204)
  async cambiarClave(@Usuario() u: UsuarioSesion, @Body(new ZodPipe(z.object({ actual: z.string().min(1, 'Escribe tu contraseña actual'), nueva: clave }))) dto: { actual: string; nueva: string }) {
    await this.usuarios.cambiarClave(u.id, dto.actual, dto.nueva);
  }

  // ── Usuarios de la clínica (solo administración) ──
  @Roles('admin')
  @Get('usuarios')
  listar() {
    return this.usuarios.listar();
  }

  @Roles('admin')
  @Post('usuarios')
  crear(@Body(new ZodPipe(usuarioDto.extend({ clave }))) dto: z.infer<typeof usuarioDto> & { clave: string }) {
    return this.usuarios.crear(dto);
  }

  @Roles('admin')
  @Patch('usuarios/:id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(usuarioDto.partial())) dto: Partial<z.infer<typeof usuarioDto>>, @Usuario() u: UsuarioSesion) {
    return this.usuarios.actualizar(id, dto, u.id);
  }

  @Roles('admin')
  @Post('usuarios/:id/clave')
  @HttpCode(204)
  async restablecer(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(z.object({ nueva: clave }))) dto: { nueva: string }) {
    await this.usuarios.restablecerClave(id, dto.nueva);
  }

  // ── Datos de la clínica ──
  @Get('clinica')
  clinica(@Usuario() u: UsuarioSesion) {
    return this.usuarios.clinica(u.sedeId);
  }

  @Roles('admin')
  @Patch('clinica')
  actualizarClinica(@Usuario() u: UsuarioSesion, @Body(new ZodPipe(clinicaDto)) dto: z.infer<typeof clinicaDto>) {
    return this.usuarios.actualizarClinica(u.sedeId, dto);
  }
}
