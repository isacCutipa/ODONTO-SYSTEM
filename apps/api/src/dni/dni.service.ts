import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { hoyLima, rangoMes } from '../common/fechas';
import { DB, Db } from '../db/db.module';
import { configuracion, dniCache, dniConsultas } from '../db/schema';
import { FallaDni, PROVEEDORES, proveedor, type Proveedor } from './proveedores';

export interface AjustesDni {
  /** Proveedor que se usa primero */
  principal: string;
  /** Si el principal falla o llega a su límite, probar con los demás */
  respaldo: boolean;
}
const CLAVE = 'dni';

@Injectable()
export class DniService {
  private readonly log = new Logger('DNI');
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Ajustes guardados; si no hay, se usa DNI_PROVEEDOR de .env o el primero con token. */
  async ajustes(): Promise<AjustesDni> {
    const [fila] = await this.db.select().from(configuracion).where(eq(configuracion.clave, CLAVE));
    if (fila) return fila.valor as AjustesDni;
    const porEnv = proveedor(process.env.DNI_PROVEEDOR ?? '');
    const conToken = PROVEEDORES.find((p) => p.token());
    return { principal: (porEnv ?? conToken ?? PROVEEDORES[0]).id, respaldo: true };
  }

  async guardarAjustes(ajustes: AjustesDni): Promise<AjustesDni> {
    await this.db.insert(configuracion).values({ clave: CLAVE, valor: ajustes })
      .onConflictDoUpdate({ target: configuracion.clave, set: { valor: ajustes, actualizadoEn: new Date() } });
    return ajustes;
  }

  /** Consultas que gastaron cupo este mes, por proveedor. */
  private async usoDelMes(): Promise<Map<string, number>> {
    const { desde, hasta } = rangoMes(hoyLima());
    const filas = await this.db
      .select({ proveedor: dniConsultas.proveedor, total: sql<number>`count(*)::int` })
      .from(dniConsultas)
      .where(and(
        gte(dniConsultas.fecha, desde), lt(dniConsultas.fecha, hasta),
        inArray(dniConsultas.resultado, ['ok', 'no_encontrado']),
      ))
      .groupBy(dniConsultas.proveedor);
    return new Map(filas.map((f) => [f.proveedor, f.total]));
  }

  /** Estado para la pantalla de Configuración. */
  async estado() {
    const [ajustes, uso, [cache]] = await Promise.all([
      this.ajustes(),
      this.usoDelMes(),
      this.db.select({ total: sql<number>`count(*)::int` }).from(dniCache),
    ]);
    return {
      ...ajustes,
      dniGuardados: cache.total,
      proveedores: PROVEEDORES.map((p) => ({
        id: p.id, nombre: p.nombre, web: p.web, variableToken: p.variableToken,
        configurado: !!p.token(), limiteMensual: p.limiteMensual, usadasMes: uso.get(p.id) ?? 0,
      })),
    };
  }

  /** Orden en que se prueban los proveedores. */
  private async orden(): Promise<Proveedor[]> {
    const { principal, respaldo } = await this.ajustes();
    const primero = proveedor(principal);
    const lista = respaldo ? [primero, ...PROVEEDORES.filter((p) => p !== primero)] : [primero];
    return lista.filter((p): p is Proveedor => !!p);
  }

  async consultar(dni: string, usuarioId: number) {
    // 1. ¿Ya se consultó antes? No gasta cupo
    const [guardado] = await this.db.select().from(dniCache).where(eq(dniCache.dni, dni));
    if (guardado) {
      return { dni, nombres: guardado.nombres, apellidos: guardado.apellidos, proveedor: proveedor(guardado.proveedor)?.nombre ?? guardado.proveedor, desdeCache: true };
    }

    // 2. Proveedores en orden, saltando los que no tienen token o ya agotaron el mes
    const orden = await this.orden();
    const uso = await this.usoDelMes();
    const motivos: string[] = [];

    for (const p of orden) {
      const token = p.token();
      if (!token) { motivos.push(`${p.nombre}: falta ${p.variableToken} en .env`); continue; }
      if ((uso.get(p.id) ?? 0) >= p.limiteMensual) { motivos.push(`${p.nombre}: ya usó sus ${p.limiteMensual} consultas del mes`); continue; }

      try {
        const datos = await p.consultar(dni, token);
        await this.registrar(p.id, dni, 'ok', usuarioId);
        await this.db.insert(dniCache).values({ dni, ...datos, proveedor: p.id }).onConflictDoNothing();
        return { dni, ...datos, proveedor: p.nombre, desdeCache: false };
      } catch (e) {
        const falla = e instanceof FallaDni ? e : new FallaDni('error', 'error inesperado');
        await this.registrar(p.id, dni, falla.tipo, usuarioId);
        this.log.warn(`${p.nombre} · DNI ${dni} · ${falla.tipo}: ${falla.message}`);
        // Si RENIEC no tiene ese DNI, otro proveedor tampoco lo tendrá: no se gasta más cupo
        if (falla.tipo === 'no_encontrado') throw new NotFoundException('No se encontró ese DNI en RENIEC. Revisa el número');
        motivos.push(`${p.nombre}: ${falla.message}`);
      }
    }

    throw new ServiceUnavailableException(
      motivos.length ? `No se pudo verificar el DNI (${motivos.join(' · ')})` : 'No hay proveedores de DNI configurados',
    );
  }

  private async registrar(prov: string, dni: string, resultado: string, usuarioId: number) {
    await this.db.insert(dniConsultas).values({ proveedor: prov, dni, resultado, usuarioId });
  }
}
