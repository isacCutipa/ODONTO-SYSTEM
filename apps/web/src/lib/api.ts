const CLAVE_TOKEN = 'odonto.token';

export const sesion = {
  token: () => localStorage.getItem(CLAVE_TOKEN),
  guardar: (t: string) => localStorage.setItem(CLAVE_TOKEN, t),
  borrar: () => localStorage.removeItem(CLAVE_TOKEN),
};

export class ApiError extends Error {
  constructor(public status: number, mensaje: string, public errores?: { campo: string; mensaje: string }[], public codigo?: string) {
    super(mensaje);
  }
}

/** Llama a la API. Agrega el token de sesión y convierte los errores en ApiError. */
export async function api<T>(ruta: string, opciones: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = sesion.token();
  let res: Response;
  try {
    res = await fetch(`/api${ruta}`, {
      method: opciones.method ?? (opciones.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(opciones.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. ¿Está encendida la API?');
  }

  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;

  const cuerpo = await res.json().catch(() => ({}));
  const mensaje = Array.isArray(cuerpo.message) ? cuerpo.message.join('. ') : cuerpo.message;
  // Sesión vencida: avisa a la app para que vuelva al login
  if (res.status === 401 && !ruta.startsWith('/auth/login')) {
    sesion.borrar();
    window.dispatchEvent(new Event('odonto:sesion-expirada'));
  }
  throw new ApiError(res.status, mensaje ?? `Error ${res.status}`, cuerpo.errores, cuerpo.codigo);
}
