/**
 * Proveedores de consulta de DNI (RENIEC).
 * Para agregar otro: crea un objeto con la misma forma y súmalo a PROVEEDORES.
 * Los tokens se leen de apps/api/.env; nunca se guardan en la base de datos.
 */

export type TipoFalla = 'no_encontrado' | 'limite' | 'token' | 'red' | 'error';

export class FallaDni extends Error {
  constructor(public tipo: TipoFalla, mensaje: string) {
    super(mensaje);
  }
}

export interface DatosDni { nombres: string; apellidos: string }

export interface Proveedor {
  id: string;
  nombre: string;
  web: string;
  variableToken: string;
  /** Consultas incluidas por mes en el plan (se puede cambiar en .env) */
  limiteMensual: number;
  token(): string | undefined;
  consultar(dni: string, token: string): Promise<DatosDni>;
}

const TIEMPO_MAXIMO = 8000;
const entero = (v: string | undefined, porDefecto: number) => (v && Number(v) > 0 ? Number(v) : porDefecto);
// RENIEC devuelve todo en mayúsculas: "DE LA CRUZ PEREZ" → "de la Cruz Perez"
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'van', 'von']);
const titulo = (s: string) => s.trim().toLowerCase().split(/\s+/)
  .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.replace(/(^|-)\p{L}/gu, (c) => c.toUpperCase())))
  .join(' ');
const unir = (...partes: (string | undefined)[]) => partes.filter(Boolean).join(' ');

async function pedir(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIEMPO_MAXIMO) });
  } catch {
    throw new FallaDni('red', 'no respondió');
  }
}

async function leerJson(res: Response): Promise<Record<string, any>> {
  return res.json().catch(() => ({}));
}

/** Errores HTTP comunes a todos los proveedores. */
function revisarEstado(res: Response, cuerpo: Record<string, any>) {
  const msj = String(cuerpo.message ?? cuerpo.error ?? '').toLowerCase();
  if (res.status === 429 || /l[íi]mite|limit|exced|cuota|quota/.test(msj)) throw new FallaDni('limite', 'se acabaron las consultas del mes');
  if (res.status === 401 || res.status === 403 || /token/.test(msj)) throw new FallaDni('token', 'el token no es válido');
  if (res.status === 404 || res.status === 422) throw new FallaDni('no_encontrado', 'DNI no encontrado');
  if (!res.ok) throw new FallaDni('error', `respondió con error ${res.status}`);
}

// ── apisperu (dniruc.apisperu.com) ──
// GET {url}/{dni}?token=XXX → { dni, nombres, apellidoPaterno, apellidoMaterno, codVerifica }
// Si falla: { success: false, message }
const apisperu: Proveedor = {
  id: 'apisperu',
  nombre: 'Apis Perú',
  web: 'https://apisperu.com',
  variableToken: 'APISPERU_TOKEN',
  get limiteMensual() { return entero(process.env.APISPERU_LIMITE_MENSUAL, 1000); },
  token: () => process.env.APISPERU_TOKEN?.trim() || undefined,
  async consultar(dni, token) {
    const base = process.env.APISPERU_URL ?? 'https://dniruc.apisperu.com/api/v1/dni';
    const res = await pedir(`${base}/${dni}?token=${encodeURIComponent(token)}`, { headers: { Accept: 'application/json' } });
    const d = await leerJson(res);
    revisarEstado(res, d);
    if (d.success === false || !d.nombres) throw new FallaDni('no_encontrado', 'DNI no encontrado');
    return { nombres: titulo(d.nombres), apellidos: titulo(unir(d.apellidoPaterno, d.apellidoMaterno)) };
  },
};

// ── Decolecta (antes apis.net.pe) ──
// GET {url}?numero={dni}  con  Authorization: Bearer XXX
// → { first_name, first_last_name, second_last_name, full_name, document_number }
const decolecta: Proveedor = {
  id: 'decolecta',
  nombre: 'Decolecta',
  web: 'https://decolecta.com',
  variableToken: 'DECOLECTA_TOKEN',
  get limiteMensual() { return entero(process.env.DECOLECTA_LIMITE_MENSUAL, 100); },
  // DNI_API_TOKEN es el nombre que se usaba antes; se sigue aceptando
  token: () => (process.env.DECOLECTA_TOKEN || process.env.DNI_API_TOKEN)?.trim() || undefined,
  async consultar(dni, token) {
    const base = process.env.DECOLECTA_URL ?? process.env.DNI_API_URL ?? 'https://api.decolecta.com/v1/reniec/dni';
    const res = await pedir(`${base}?numero=${dni}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    const d = await leerJson(res);
    revisarEstado(res, d);
    const nombres = d.first_name ?? d.nombres;
    if (!nombres) throw new FallaDni('no_encontrado', 'DNI no encontrado');
    return {
      nombres: titulo(nombres),
      apellidos: titulo(unir(d.first_last_name ?? d.apellidoPaterno, d.second_last_name ?? d.apellidoMaterno)),
    };
  },
};

export const PROVEEDORES: Proveedor[] = [apisperu, decolecta];
export const proveedor = (id: string) => PROVEEDORES.find((p) => p.id === id);
