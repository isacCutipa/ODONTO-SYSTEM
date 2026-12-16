import { lazy, type ComponentType } from 'react';

/**
 * Cada pantalla se descarga recién cuando se abre (o cuando el mouse pasa por el menú),
 * así el primer ingreso baja mucho menos código.
 */
const CARGAS = {
  inicio: () => import('./pages/Inicio'),
  agenda: () => import('./pages/Agenda'),
  pacientes: () => import('./pages/Pacientes'),
  ficha: () => import('./pages/PacienteFicha'),
  tratamientos: () => import('./pages/Tratamientos'),
  perfil: () => import('./pages/Perfil'),
  atencion: () => import('./pages/Atencion'),
  caja: () => import('./pages/Caja'),
  reportes: () => import('./pages/Reportes'),
  recordatorios: () => import('./pages/Recordatorios'),
  configuracion: () => import('./pages/Configuracion'),
  login: () => import('./pages/Login'),
  landing: () => import('./pages/Landing'),
  confirmar: () => import('./pages/ConfirmarCita'),
  receta: () => import('./pages/ImprimirReceta'),
  historia: () => import('./pages/ImprimirHistoria'),
  consentimiento: () => import('./pages/ImprimirConsentimiento'),
};

function perezosa<K extends keyof typeof CARGAS, N extends string>(clave: K, nombre: N) {
  return lazy(() => CARGAS[clave]().then((m) => ({ default: (m as unknown as Record<N, ComponentType>)[nombre] })));
}

export const Inicio = perezosa('inicio', 'Inicio');
export const Agenda = perezosa('agenda', 'Agenda');
export const Pacientes = perezosa('pacientes', 'Pacientes');
export const PacienteFicha = perezosa('ficha', 'PacienteFicha');
export const Tratamientos = perezosa('tratamientos', 'Tratamientos');
export const Perfil = perezosa('perfil', 'Perfil');
export const Atencion = perezosa('atencion', 'Atencion');
export const Caja = perezosa('caja', 'Caja');
export const Reportes = perezosa('reportes', 'Reportes');
export const Recordatorios = perezosa('recordatorios', 'Recordatorios');
export const Configuracion = perezosa('configuracion', 'Configuracion');
export const Login = perezosa('login', 'Login');
export const Landing = perezosa('landing', 'Landing');
export const ConfirmarCita = perezosa('confirmar', 'ConfirmarCita');
export const ImprimirReceta = perezosa('receta', 'ImprimirReceta');
export const ImprimirHistoria = perezosa('historia', 'ImprimirHistoria');
export const ImprimirConsentimiento = perezosa('consentimiento', 'ImprimirConsentimiento');

const POR_RUTA: Record<string, () => Promise<unknown>> = {
  '/': CARGAS.inicio, '/agenda': CARGAS.agenda, '/pacientes': CARGAS.pacientes, '/tratamientos': CARGAS.tratamientos,
  '/perfil': CARGAS.perfil, '/caja': CARGAS.caja, '/reportes': CARGAS.reportes, '/recordatorios': CARGAS.recordatorios,
  '/configuracion': CARGAS.configuracion,
};

/** Descarga por adelantado el código de una pantalla (al pasar el mouse por el menú). */
export function precargarPantalla(ruta: string) {
  POR_RUTA[ruta]?.().catch(() => { /* si falla, se reintenta al abrirla */ });
}

/** Con la sesión abierta y el navegador libre, deja listas las pantallas de todos los días. */
export function precargarLoComun() {
  const hacer = () => [CARGAS.agenda, CARGAS.pacientes, CARGAS.ficha, CARGAS.atencion].forEach((f) => f().catch(() => {}));
  if ('requestIdleCallback' in window) window.requestIdleCallback(hacer, { timeout: 4000 });
  else setTimeout(hacer, 2000);
}
