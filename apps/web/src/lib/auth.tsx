import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, sesion } from './api';
import type { Sede, UsuarioSesion } from './tipos';

interface Estado { usuario: UsuarioSesion | null; sedes: Sede[]; cargando: boolean }
interface Auth extends Estado {
  sede: Sede | null;
  iniciarSesion: (email: string, password: string) => Promise<void>;
  cerrarSesion: () => void;
  /** Tras editar el perfil, se refleja al instante (nombre, color…) sin volver a iniciar sesión. */
  actualizarUsuario: (cambios: Partial<UsuarioSesion>) => void;
}

const Contexto = createContext<Auth | null>(null);

export function ProveedorAuth({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ usuario: null, sedes: [], cargando: !!sesion.token() });

  const cerrarSesion = useCallback(() => {
    sesion.borrar();
    setEstado({ usuario: null, sedes: [], cargando: false });
  }, []);

  // Al abrir la app con un token guardado, se recupera el perfil
  useEffect(() => {
    if (!sesion.token()) return;
    api<{ usuario: UsuarioSesion; sedes: Sede[] }>('/auth/yo')
      .then((r) => setEstado({ ...r, cargando: false }))
      .catch(cerrarSesion);
  }, [cerrarSesion]);

  useEffect(() => {
    window.addEventListener('odonto:sesion-expirada', cerrarSesion);
    return () => window.removeEventListener('odonto:sesion-expirada', cerrarSesion);
  }, [cerrarSesion]);

  const iniciarSesion = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; usuario: UsuarioSesion; sedes: Sede[] }>('/auth/login', {
      body: { email, password },
    });
    sesion.guardar(r.token);
    setEstado({ usuario: r.usuario, sedes: r.sedes, cargando: false });
  }, []);

  const actualizarUsuario = useCallback((cambios: Partial<UsuarioSesion>) => {
    setEstado((e) => (e.usuario ? { ...e, usuario: { ...e.usuario, ...cambios } } : e));
  }, []);

  const valor = useMemo<Auth>(() => ({
    ...estado,
    sede: estado.sedes.find((s) => s.id === estado.usuario?.sedeId) ?? null,
    iniciarSesion, cerrarSesion, actualizarUsuario,
  }), [estado, iniciarSesion, cerrarSesion, actualizarUsuario]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <ProveedorAuth>');
  return ctx;
}
