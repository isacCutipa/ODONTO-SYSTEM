import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { api } from './api';

/** Color, logo, letra y lema de la clínica: vienen de Configuración → Marca, así cada clínica tiene la suya. */
export interface Marca {
  nombre: string;
  color: string;
  logo: string | null;
  logoMonocromo: boolean;
  letra: 'cursiva' | 'moderna';
  lema: string;
}

export const MARCA_BASE: Marca = {
  nombre: '', color: '#4a6cd8', logo: null, logoMonocromo: true, letra: 'cursiva', lema: 'Consultorio odontológico',
};

const LLAVE = 'odonto.marca';
function guardada(): Marca | undefined {
  try { const t = localStorage.getItem(LLAVE); return t ? { ...MARCA_BASE, ...JSON.parse(t) } : undefined; } catch { return undefined; }
}

// ── Colores ──
const aRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** Mezcla el color con blanco (t > 0) o con negro (t < 0). */
const mezclar = (hex: string, t: number) => aHex(aRgb(hex).map((v) => (t > 0 ? v + (255 - v) * t : v * (1 + t))));
/** Luminosidad percibida (0 negro, 1 blanco). */
export const luminosidad = (hex: string) => {
  const [r, g, b] = aRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Toda la paleta sale de un solo color. Si es muy claro, se oscurece para que los textos se lean sobre blanco. */
export function paleta(color: string) {
  let base = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : MARCA_BASE.color;
  while (luminosidad(base) > 0.32) base = mezclar(base, -0.08);
  return {
    '--color-brand': base,
    '--color-brand-dark': mezclar(base, -0.18),
    '--color-brand-soft': mezclar(base, 0.88),
    '--color-brand-claro': mezclar(base, 0.32),
    '--color-info': base,
    '--color-info-soft': mezclar(base, 0.88),
  };
}

function aplicar(m: Marca) {
  const raiz = document.documentElement;
  for (const [k, v] of Object.entries(paleta(m.color))) raiz.style.setProperty(k, v);
  if (m.nombre) document.title = m.nombre;
  // El ícono de la pestaña: el logo de la clínica (si tiene)
  const icono = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icono) {
    icono.href = m.logo ?? '/favicon.svg';
    icono.type = m.logo?.startsWith('data:image/svg') ? 'image/svg+xml' : m.logo ? 'image/png' : 'image/svg+xml';
  }
}

export const consultaMarca = {
  queryKey: ['marca'] as const,
  queryFn: () => api<Marca>('/publico/marca'),
  staleTime: 5 * 60_000,
};

const Contexto = createContext<Marca>(MARCA_BASE);
export const useMarca = () => useContext(Contexto);

/** Carga la marca (primero la última guardada en este navegador, para que no "parpadee") y pinta los colores. */
export function ProveedorMarca({ children }: { children: ReactNode }) {
  const { data } = useQuery({ ...consultaMarca, initialData: guardada, initialDataUpdatedAt: 0 });
  const marca = data ?? MARCA_BASE;
  useEffect(() => {
    aplicar(marca);
    try { localStorage.setItem(LLAVE, JSON.stringify(marca)); } catch { /* sin almacenamiento */ }
  }, [marca]);
  return <Contexto.Provider value={marca}>{children}</Contexto.Provider>;
}

/** Para la vista previa en Configuración: muestra el logo con una marca que aún no se guarda. */
export function MarcaDePrueba({ m, children }: { m: Marca; children: ReactNode }) {
  return <Contexto.Provider value={m}>{children}</Contexto.Provider>;
}
