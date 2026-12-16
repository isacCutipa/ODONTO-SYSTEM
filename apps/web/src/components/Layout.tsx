import { BarChart3, CalendarDays, LayoutDashboard, ListChecks, LogOut, Menu, MessageCircle, Settings, Users, Wallet, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { cx, diaLima } from '../lib/formato';
import type { Rol } from '../lib/tipos';
import { ContinuarAtencion } from './ContinuarAtencion';
import { Logo } from './Logo';
import { Avatar, Esqueleto } from './ui';
import { precargarLoComun, precargarPantalla } from '../rutas';

const MENU: { a: string; texto: string; icono: typeof Users; roles?: Rol[] }[] = [
  { a: '/', texto: 'Inicio', icono: LayoutDashboard },
  { a: '/agenda', texto: 'Agenda', icono: CalendarDays },
  { a: '/pacientes', texto: 'Pacientes', icono: Users },
  { a: '/tratamientos', texto: 'Tratamientos', icono: ListChecks, roles: ['admin', 'doctor'] },
  { a: '/caja', texto: 'Caja', icono: Wallet, roles: ['admin', 'recepcion'] },
  { a: '/reportes', texto: 'Reportes', icono: BarChart3 },
  { a: '/recordatorios', texto: 'Recordatorios', icono: MessageCircle },
  { a: '/configuracion', texto: 'Configuración', icono: Settings, roles: ['admin'] },
];
const NOMBRE_ROL: Record<Rol, string> = { admin: 'Administración', doctor: 'Doctor', recepcion: 'Recepción' };

/** Estructura de las pantallas internas: menú lateral + contenido. */
export function Layout() {
  const { usuario, cerrarSesion } = useAuth();
  const cliente = useQueryClient();
  const ruta = useLocation().pathname;
  const [menuAbierto, setMenuAbierto] = useState(false);
  // En el celular el menú se cierra solo al cambiar de pantalla
  useEffect(() => { setMenuAbierto(false); }, [ruta]);
  useEffect(() => { precargarLoComun(); }, []);
  if (!usuario) return null;

  // Precarga los datos de una sección al pasar el mouse por el menú
  const precargar = (a: string) => {
    precargarPantalla(a);
    if (a === '/') { cliente.prefetchQuery(consultas.resumen()); cliente.prefetchQuery(consultas.citasHoy()); cliente.prefetchQuery(consultas.doctores()); }
    if (a === '/agenda') { cliente.prefetchQuery(consultas.doctores()); cliente.prefetchQuery(consultas.citasDia(diaLima(), usuario.sedeId)); }
    if (a === '/pacientes') cliente.prefetchQuery(consultas.panelPacientes(`${usuario.rol === 'doctor' ? `doctorId=${usuario.id}&` : ''}orden=creado&dir=desc`));
    if (a === '/reportes') {
      if (usuario.rol === 'recepcion') cliente.prefetchQuery(consultas.porCobrar());
      else cliente.prefetchQuery(consultas.reporte(`${diaLima().slice(0, 8)}01`, diaLima(), null));
    }
    if (a === '/caja' && usuario.rol !== 'doctor') cliente.prefetchQuery(consultas.caja());
    if (a === '/tratamientos') cliente.prefetchQuery(consultas.catalogo());
    if (a === '/configuracion') cliente.prefetchQuery(consultas.estadoDni());
    if (a === '/recordatorios') cliente.prefetchQuery(consultas.recordatorios(diaLima(1)));
  };
  const menu = MENU.filter((m) => !m.roles || m.roles.includes(usuario.rol));
  // Barra inferior del celular: las 4 pantallas de todos los días + "Más"
  const abajo = menu.filter((m) => ['/', '/agenda', '/pacientes', '/recordatorios'].includes(m.a));

  const contenidoMenu = (idActivo: string) => (
    <>
      <nav className="mt-9 flex flex-col gap-1">
        {menu.map(({ a, texto, icono: Icono }) => (
          <NavLink key={a} to={a} end={a === '/'} onMouseEnter={() => precargar(a)} onFocus={() => precargar(a)} className="relative rounded-full px-3.5 py-2.5">
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span layoutId={idActivo} className="absolute inset-0 rounded-full bg-brand-claro"
                    transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
                )}
                <span className={cx('relative flex items-center gap-3 text-[14px]', isActive ? 'font-semibold text-white' : 'font-medium text-muted hover:text-ink')}>
                  <Icono className="size-[18px]" /> {texto}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex items-center gap-1 rounded-2xl bg-canvas p-1.5">
        <NavLink to="/perfil" title="Mi perfil" className={({ isActive }) => cx('flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 transition hover:bg-white', isActive && 'bg-white')}>
          <Avatar nombre={usuario.nombre} color={usuario.color} tamano={34} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-bold">{usuario.nombre}</p>
            <p className="truncate text-[11px] text-muted">{NOMBRE_ROL[usuario.rol]} · Mi perfil</p>
          </div>
        </NavLink>
        <button onClick={cerrarSesion} title="Cerrar sesión" aria-label="Cerrar sesión"
          className="rounded-lg p-1.5 text-muted transition hover:bg-white hover:text-danger">
          <LogOut className="size-4" />
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-full lg:p-3">
      {/* Todo dentro de un lienzo blanco, como un panel: menú a la izquierda y tarjetas grises a la derecha */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white lg:flex-row lg:rounded-[32px] lg:shadow-[0_24px_60px_-40px_rgba(30,40,90,0.35)]">
        {/* Computadora: menú lateral fijo */}
        <aside className="relative z-10 hidden w-[240px] shrink-0 flex-col px-4 py-6 lg:flex">
          <div className="px-2"><Logo /></div>
          {contenidoMenu('menu-activo')}
        </aside>

        {/* Celular y tablet: barra superior con el botón del menú */}
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-2.5 lg:hidden">
          <Logo />
          <button onClick={() => setMenuAbierto(true)} aria-label="Abrir menú" aria-expanded={menuAbierto}
            className="ml-auto grid size-10 place-items-center rounded-full bg-canvas text-ink"><Menu className="size-5" /></button>
        </div>
        <AnimatePresence>
          {menuAbierto && (
            <>
              <motion.div key="fondo" className="fixed inset-0 z-40 bg-ink/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                onClick={() => setMenuAbierto(false)} />
              <motion.aside key="cajon" role="dialog" aria-label="Menú"
                className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col bg-white px-4 pb-5 pt-4 shadow-2xl lg:hidden"
                initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
                <div className="flex items-center px-2">
                  <Logo />
                  <button onClick={() => setMenuAbierto(false)} aria-label="Cerrar menú" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-canvas"><X className="size-5" /></button>
                </div>
                {contenidoMenu('menu-activo-cajon')}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <Suspense fallback={<Esqueleto />}><Outlet /></Suspense>
        </main>
        <ContinuarAtencion />

        {/* Celular: accesos de todos los días abajo, al alcance del pulgar */}
        <nav className="flex shrink-0 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Accesos rápidos">
          {abajo.map(({ a, texto, icono: Icono }) => (
            <NavLink key={a} to={a} end={a === '/'}
              className={({ isActive }) => cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold', isActive ? 'text-brand' : 'text-subtle')}>
              <Icono className="size-5" /> {texto}
            </NavLink>
          ))}
          <button onClick={() => setMenuAbierto(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold text-subtle">
            <Menu className="size-5" /> Más
          </button>
        </nav>
      </div>
    </div>
  );
}

/** Encabezado + cuerpo de cada pantalla. */
export function Pagina({ titulo, subtitulo, acciones, encabezado = true, children }: {
  titulo: string; subtitulo?: string; acciones?: ReactNode;
  /** false: la página trae su propia portada (el Inicio); el título queda solo para lectores de pantalla */
  encabezado?: boolean; children: ReactNode;
}) {
  if (!encabezado) {
    return (
      <motion.div className="flex flex-1 flex-col gap-5 px-4 pb-6 pt-4 md:px-7 md:pb-7 md:pt-6"
        initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <h1 className="sr-only">{titulo}</h1>
        {children}
      </motion.div>
    );
  }
  return (
    <>
      <header className="sticky top-0 z-10 flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 bg-white px-4 py-3 md:min-h-[88px] md:px-7 md:pt-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.03em] md:text-[28px]">{titulo}</h1>
          {subtitulo && <p className="truncate text-sm text-muted">{subtitulo}</p>}
        </div>
        {acciones}
      </header>
      <motion.div
        className="flex flex-1 flex-col gap-5 px-4 pb-6 pt-1 md:px-7 md:pb-7"
        initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}
      >
        {children}
      </motion.div>
    </>
  );
}

