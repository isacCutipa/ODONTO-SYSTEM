import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { sedes, usuarios, usuarioSedes , type Turno } from '../db/schema';

type Rol = 'admin' | 'doctor' | 'recepcion';
export interface DatosPerfil { nombre: string; email: string; telefono?: string | null; especialidad?: string | null; cop?: string | null; color?: string }
export interface DatosUsuario extends DatosPerfil { rol: Rol; esDoctor: boolean; activo?: boolean; turnos?: Turno[]; enWeb?: boolean }

const publico = (u: typeof usuarios.$inferSelect) => ({
  id: u.id, nombre: u.nombre, email: u.email, telefono: u.telefono, rol: u.rol, esDoctor: u.esDoctor,
  especialidad: u.especialidad, cop: u.cop, color: u.color, activo: u.activo, creadoEn: u.creadoEn,
  turnos: u.turnos, enWeb: u.enWeb,
});

/** Datos y credenciales de los usuarios: cada uno edita los suyos; la administración, los de todos. */
@Injectable()
export class UsuariosService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private async uno(id: number) {
    const [u] = await this.db.select().from(usuarios).where(eq(usuarios.id, id));
    if (!u) throw new NotFoundException('Usuario no encontrado');
    return u;
  }

  private async emailLibre(email: string, excepto?: number) {
    const [otro] = await this.db.select({ id: usuarios.id }).from(usuarios)
      .where(excepto ? and(eq(usuarios.email, email), ne(usuarios.id, excepto)) : eq(usuarios.email, email));
    if (otro) throw new ConflictException('Ese correo ya lo usa otro usuario');
  }

  /** No se puede dejar a la clínica sin ningún administrador activo. */
  private async quedaAdmin(excepto: number) {
    const [{ n }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(usuarios)
      .where(and(eq(usuarios.rol, 'admin'), eq(usuarios.activo, true), ne(usuarios.id, excepto)));
    if (Number(n) === 0) throw new BadRequestException('Debe quedar al menos un administrador activo');
  }

  // ── Mi perfil ──
  async perfil(id: number) {
    return publico(await this.uno(id));
  }

  async actualizarPerfil(id: number, dto: DatosPerfil) {
    const email = dto.email.toLowerCase().trim();
    await this.emailLibre(email, id);
    const [u] = await this.db.update(usuarios).set({ ...dto, email }).where(eq(usuarios.id, id)).returning();
    return publico(u);
  }

  async cambiarClave(id: number, actual: string, nueva: string) {
    const u = await this.uno(id);
    if (!(await compare(actual, u.passwordHash))) throw new BadRequestException('La contraseña actual no es correcta');
    if (actual === nueva) throw new BadRequestException('La nueva contraseña debe ser distinta a la actual');
    await this.db.update(usuarios).set({ passwordHash: await hash(nueva, 10) }).where(eq(usuarios.id, id));
  }

  // ── Administración ──
  async listar() {
    const lista = await this.db.select().from(usuarios).orderBy(asc(usuarios.activo), asc(usuarios.nombre));
    return lista.map(publico).sort((a, b) => Number(b.activo) - Number(a.activo));
  }

  async crear(dto: DatosUsuario & { clave: string }) {
    const email = dto.email.toLowerCase().trim();
    await this.emailLibre(email);
    const { clave, ...datos } = dto;
    return this.db.transaction(async (tx) => {
      const [u] = await tx.insert(usuarios).values({ ...datos, email, passwordHash: await hash(clave, 10) }).returning();
      // Con una sola sede, todos trabajan en ella
      const todas = await tx.select({ id: sedes.id }).from(sedes);
      if (todas.length) await tx.insert(usuarioSedes).values(todas.map((s) => ({ usuarioId: u.id, sedeId: s.id })));
      return publico(u);
    });
  }

  async actualizar(id: number, dto: Partial<DatosUsuario>, actorId: number) {
    const u = await this.uno(id);
    if (id === actorId && dto.activo === false) throw new BadRequestException('No puedes desactivar tu propio usuario');
    if (u.rol === 'admin' && ((dto.rol && dto.rol !== 'admin') || dto.activo === false)) await this.quedaAdmin(id);
    const email = dto.email?.toLowerCase().trim();
    if (email) await this.emailLibre(email, id);
    const [nuevo] = await this.db.update(usuarios).set({ ...dto, ...(email && { email }) }).where(eq(usuarios.id, id)).returning();
    return publico(nuevo);
  }

  async restablecerClave(id: number, nueva: string) {
    await this.uno(id);
    await this.db.update(usuarios).set({ passwordHash: await hash(nueva, 10) }).where(eq(usuarios.id, id));
  }

  // ── Datos de la clínica ──
  async clinica(sedeId: number) {
    const [s] = await this.db.select().from(sedes).where(eq(sedes.id, sedeId));
    if (!s) throw new NotFoundException('Sede no encontrada');
    return s;
  }

  async actualizarClinica(sedeId: number, dto: Partial<Omit<typeof sedes.$inferInsert, 'id'>>) {
    const [s] = await this.db.update(sedes).set(dto).where(eq(sedes.id, sedeId)).returning();
    if (!s) throw new NotFoundException('Sede no encontrada');
    return s;
  }
}
