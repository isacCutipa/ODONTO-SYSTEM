import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export type Rol = 'admin' | 'doctor' | 'recepcion';

export interface UsuarioSesion {
  id: number;
  nombre: string;
  rol: Rol;
  esDoctor: boolean;
  sedeId: number;
}

export const ES_PUBLICO = 'esPublico';
/** Marca una ruta que no necesita sesión (login, confirmación de cita). */
export const Publico = () => SetMetadata(ES_PUBLICO, true);

export const ROLES = 'roles';
/** Limita una ruta a ciertos roles. Sin este decorador, basta con tener sesión. */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES, roles);

/** Entrega el usuario de la sesión en un parámetro del controlador. */
export const Usuario = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioSesion => ctx.switchToHttp().getRequest().usuario,
);
