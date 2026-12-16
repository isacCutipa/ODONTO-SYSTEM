import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { Publico, Usuario, UsuarioSesion } from './auth.decorators';
import { AuthService } from './auth.service';

const loginDto = z.object({
  email: z.email('Correo inválido'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
  sedeId: z.number().int().positive().optional(),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  login(@Body(new ZodPipe(loginDto)) dto: z.infer<typeof loginDto>, @Ip() ip: string) {
    return this.auth.login(dto.email, dto.password, dto.sedeId, ip);
  }

  @Get('yo')
  yo(@Usuario() usuario: UsuarioSesion) {
    return this.auth.perfil(usuario);
  }
}
