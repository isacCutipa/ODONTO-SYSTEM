import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Simbolo } from './components/Logo';
import { useAuth } from './lib/auth';
import { Suspense } from 'react';
import {
  Agenda, Atencion, Caja, Configuracion, ConfirmarCita, ImprimirConsentimiento, ImprimirHistoria, ImprimirReceta,
  Inicio, Landing, Login, PacienteFicha, Pacientes, Perfil, Recordatorios, Reportes, Tratamientos,
} from './rutas';

/** Pantalla completa mientras abre: el logo de la clínica respirando. */
function PantallaCarga({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div role="status" className="grid h-full place-items-center">
      <div className="flex flex-col items-center gap-3 text-sm font-medium text-muted">
        <span className="animate-pulse"><Simbolo tamano={56} /></span>
        {texto}
      </div>
    </div>
  );
}

/** Solo deja pasar con sesión iniciada; si no, manda al login. */
function Privado() {
  const { usuario, cargando } = useAuth();
  const ubicacion = useLocation();
  if (cargando) return <PantallaCarga texto="Abriendo tu sesión…" />;
  // Sin sesión, la portada pública del consultorio; las demás rutas piden iniciar sesión
  if (!usuario) return ubicacion.pathname === '/' ? <Landing /> : <Navigate to="/login" replace state={{ desde: ubicacion.pathname }} />;
  return <Layout />;
}

/** Igual que Privado pero sin menú: para las hojas que se imprimen o guardan en PDF. */
function PrivadoSinMenu() {
  const { usuario, cargando } = useAuth();
  if (cargando) return <PantallaCarga />;
  if (!usuario) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function App() {
  return (
    <Suspense fallback={<PantallaCarga />}>
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* Página pública del enlace que recibe el paciente por WhatsApp */}
      <Route path="/c/:token" element={<ConfirmarCita />} />
      <Route element={<PrivadoSinMenu />}>
        <Route path="imprimir/receta/:id" element={<ImprimirReceta />} />
        <Route path="imprimir/historia/:id" element={<ImprimirHistoria />} />
        <Route path="imprimir/consentimiento/:id" element={<ImprimirConsentimiento />} />
      </Route>
      <Route element={<Privado />}>
        <Route index element={<Inicio />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="pacientes" element={<Pacientes />} />
        <Route path="pacientes/:id" element={<PacienteFicha />} />
        <Route path="tratamientos" element={<Tratamientos />} />
        <Route path="perfil" element={<Perfil />} />
        <Route path="atenciones/:id" element={<Atencion />} />
        <Route path="caja" element={<Caja />} />
        <Route path="reportes" element={<Reportes />} />
        <Route path="recordatorios" element={<Recordatorios />} />
        <Route path="configuracion" element={<Configuracion />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
