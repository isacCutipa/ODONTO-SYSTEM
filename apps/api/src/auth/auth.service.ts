import { LimiteIntentos } from './limite-intentos';
import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { usuarios } from '../db/schema';
import { UsuarioSesion } from './auth.decorators';

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, private readonly jwt: JwtService) {}

  private readonly intentos = new LimiteIntentos();

  async login(email: string, password: string, sedeIdPedida?: number, ip = '') {
    const correo = email.toLowerCase().trim();
    this.intentos.revisar(correo, ip);
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.email, correo),
      with: { sedes: { with: { sede: true } } },
    });
    // Mismo mensaje si falla el correo o la contraseña, para no revelar qué cuentas existen
    const valido = usuario?.activo && (await compare(password, usuario.passwordHash));
    if (!usuario || !valido) {
      const quedan = this.intentos.fallo(correo, ip);
      throw new UnauthorizedException(quedan > 0 && quedan <= 2
        ? `Correo o contraseña incorrectos. Te queda${quedan === 1 ? '' : 'n'} ${quedan} intento${quedan === 1 ? '' : 's'} antes de esperar 15 minutos.`
        : quedan === 0 ? 'Correo o contraseña incorrectos. Por seguridad, espera 15 minutos antes de volver a intentar.'
        : 'Correo o contraseña incorrectos');
    }
    this.intentos.exito(correo);

    // Con una sola sede no se pregunta: se usa la del usuario. Si algún día hay más, se puede enviar sedeId.
    const sedes = usuario.sedes.map((s) => s.sede).sort((a, b) => a.id - b.id);
    const sedeId = sedeIdPedida ?? sedes[0]?.id;
    if (!sedeId || !sedes.some((s) => s.id === sedeId)) {
      throw new ForbiddenException('Tu usuario no tiene una sede asignada');
    }

    const sesion: UsuarioSesion = {
      id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, esDoctor: usuario.esDoctor, sedeId,
    };
    return {
      token: await this.jwt.signAsync(sesion),
      usuario: { ...sesion, email: usuario.email, especialidad: usuario.especialidad, color: usuario.color },
      sedes,
    };
  }

  async perfil(sesion: UsuarioSesion) {
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, sesion.id),
      with: { sedes: { with: { sede: true } } },
    });
    if (!usuario?.activo) throw new UnauthorizedException('Usuario inactivo');
    return {
      usuario: {
        id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, esDoctor: usuario.esDoctor,
        sedeId: sesion.sedeId, email: usuario.email, especialidad: usuario.especialidad, color: usuario.color, telefono: usuario.telefono, cop: usuario.cop,
      },
      sedes: usuario.sedes.map((s) => s.sede),
    };
  }
}
