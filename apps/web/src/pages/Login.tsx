import { ArrowLeft, ArrowRight, CalendarCheck2, Check, Eye, EyeOff, Lock, Mail, MessageCircle, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { AnimatePresence, motion, useAnimationControls } from 'motion/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo, Simbolo, TRAZO_DIENTE } from '../components/Logo';
import { useMarca } from '../lib/marca';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/formato';

const BENEFICIOS = ['Agenda por doctor', 'Odontograma digital', 'Recordatorios por WhatsApp'];

// Cuentas de demostración: solo se muestran al desarrollar (npm run dev)
const DEMO = [
  { rol: 'Administración', email: 'admin@odontofamily.pe' },
  { rol: 'Dra. Lucía', email: 'doctora@odontofamily.pe' },
  { rol: 'Dr. Carlos', email: 'doctor@odontofamily.pe' },
  { rol: 'Recepción', email: 'recepcion@odontofamily.pe' },
];

const aparecer = {
  oculto: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const } },
};

export function Login() {
  const marca = useMarca();
  const { usuario, iniciarSesion } = useAuth();
  const navegar = useNavigate();
  const destino = (useLocation().state as { desde?: string } | null)?.desde ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [fase, setFase] = useState<'reposo' | 'enviando' | 'listo'>('reposo');
  const [error, setError] = useState<string | null>(null);
  const tarjeta = useAnimationControls();

  // Con sesión abierta no tiene sentido ver el login (salvo durante la animación de éxito)
  if (usuario && fase === 'reposo') return <Navigate to={destino} replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (fase !== 'reposo') return;
    setError(null);
    setFase('enviando');
    try {
      await iniciarSesion(email, password);
      setFase('listo');
      setTimeout(() => navegar(destino, { replace: true }), 220);
    } catch (err) {
      setFase('reposo');
      setError(err instanceof ApiError ? err.message : 'Ocurrió un error inesperado');
      tarjeta.start({ x: [0, -10, 10, -7, 7, -3, 0], transition: { duration: 0.45 } }); // sacudida
    }
  }

  return (
    <div className="grid min-h-full bg-white lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* ── Panel de la marca ── */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-dark via-brand to-brand-claro text-white lg:flex lg:flex-col">
        <Decoracion />
        <div className="relative z-10 flex flex-1 flex-col p-10 xl:p-14">
          <Link to="/" className="self-start"><Logo invertido animado /></Link>

          <div className="my-auto max-w-lg py-10">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
              <motion.div animate={{ y: [0, -10, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} className="mb-8 inline-block">
                <Simbolo tamano={120} invertido animado />
              </motion.div>
              <h1 className="text-[44px] font-semibold leading-[1.05] tracking-[-0.04em] xl:text-[54px]">
                Tu consultorio,<br /><span className="font-logo font-normal">en orden.</span>
              </h1>
              <p className="mt-4 max-w-md text-[17px] leading-relaxed text-white/80">
                Citas, historias clínicas, odontogramas y caja de {marca.nombre || 'la clínica'}, en un solo lugar.
              </p>
            </motion.div>
            <Novedades />
          </div>

          <p className="text-xs text-white/60">© {new Date().getFullYear()} {marca.nombre} · {marca.lema}</p>
        </div>
      </aside>

      {/* ── Formulario ── */}
      <main className="relative flex flex-col px-6 py-6 sm:px-10">
        {/* En el celular, la marca va arriba en una franja */}
        <div className="-mx-6 -mt-6 mb-8 bg-gradient-to-br from-brand-dark via-brand to-brand-claro px-6 pb-10 pt-6 text-white sm:-mx-10 sm:px-10 lg:hidden">
          <Logo invertido animado />
          <p className="mt-6 text-[28px] font-semibold leading-tight tracking-[-0.03em]">Tu consultorio, <span className="font-logo font-normal">en orden.</span></p>
        </div>
        <Link to="/" className="inline-flex items-center gap-2 self-end rounded-full px-4 py-2 text-sm font-semibold text-muted transition hover:bg-canvas hover:text-ink">
          <ArrowLeft className="size-4" /> Volver a la página
        </Link>

        <div className="my-auto w-full max-w-[400px] self-center py-8">
          <motion.div initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } } }}>
            <motion.p variants={aparecer} className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
              <ShieldCheck className="size-3.5" /> Acceso del personal
            </motion.p>
            <motion.h2 variants={aparecer} className="mt-4 text-[34px] font-semibold leading-tight tracking-[-0.035em]">Bienvenido de nuevo</motion.h2>
            <motion.p variants={aparecer} className="mt-1.5 text-[15px] text-muted">Ingresa con tu cuenta para continuar.</motion.p>

            <motion.form variants={aparecer} onSubmit={enviar} className="mt-8">
              <motion.div animate={tarjeta} className="space-y-4">
                <CampoIcono etiqueta="Correo electrónico" icono={<Mail className="size-4" />}>
                  <input type="email" required autoComplete="username" autoFocus value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder="tucorreo@clinica.pe" className={ENTRADA} />
                </CampoIcono>
                <CampoIcono etiqueta="Contraseña" icono={<Lock className="size-4" />}
                  extremo={
                    <button type="button" onClick={() => setVerClave((v) => !v)}
                      aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="rounded-md p-1 text-subtle transition hover:text-ink">
                      {verClave ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  }>
                  <input type={verClave ? 'text' : 'password'} required autoComplete="current-password" value={password}
                    onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className={ENTRADA} />
                </CampoIcono>
              </motion.div>

              <AnimatePresence initial={false}>
                {error && (
                  <motion.p role="alert" key={error}
                    initial={{ opacity: 0, height: 0, marginTop: 0 }} animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                    className="overflow-hidden rounded-xl bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger">
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <motion.button type="submit" disabled={fase !== 'reposo'}
                whileHover={{ scale: 1.015 }} whileTap={{ scale: 0.98 }}
                className={cx('group mt-6 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-white shadow-[0_16px_30px_-16px_var(--color-brand)] transition-colors disabled:cursor-default',
                  fase === 'listo' ? 'bg-ok' : 'bg-brand hover:bg-brand-dark')}>
                <AnimatePresence mode="wait" initial={false}>
                  {fase === 'reposo' && (
                    <motion.span key="r" {...CAMBIO} className="flex items-center gap-2">
                      Ingresar <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </motion.span>
                  )}
                  {fase === 'enviando' && (
                    <motion.span key="e" {...CAMBIO} className="flex items-center gap-2">
                      <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Verificando…
                    </motion.span>
                  )}
                  {fase === 'listo' && (
                    <motion.span key="l" {...CAMBIO} className="flex items-center gap-2">
                      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                        <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35 }} />
                      </svg>
                      ¡Listo!
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
              <p className="mt-4 text-center text-xs text-muted">¿Olvidaste tu contraseña? Pídele a administración que te la cambie.</p>
            </motion.form>

            {import.meta.env.DEV && (
              <motion.div variants={aparecer} className="mt-8 rounded-2xl bg-canvas p-4">
                <p className="text-xs font-semibold text-muted">Cuentas de demostración (contraseña: demo1234)</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEMO.map((d) => (
                    <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword('demo1234'); setError(null); }}
                      className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-muted ring-1 ring-line transition hover:bg-brand-soft hover:text-brand">
                      {d.rol}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </motion.div>
        </div>

        <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-xs text-muted">
          {BENEFICIOS.map((b) => <span key={b} className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-brand" />{b}</span>)}
        </p>
      </main>
    </div>
  );
}

/** Avisos que van apareciendo en el panel de la marca: así se ve el día a día con el sistema. */
const AVISOS = [
  { icono: CalendarCheck2, titulo: 'Cita confirmada', texto: 'María confirmó su cita de mañana, 10:00' },
  { icono: MessageCircle, titulo: 'Recordatorio enviado', texto: '8 pacientes avisados por WhatsApp' },
  { icono: Sparkles, titulo: 'Odontograma al día', texto: 'Resina en la pieza 36, registrada' },
  { icono: Wallet, titulo: 'Caja cerrada', texto: 'Cuadró exacto: S/ 1,240.00' },
];
function Novedades() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % AVISOS.length), 3200); return () => clearInterval(t); }, []);
  return (
    <div aria-hidden className="relative mt-10 h-[150px] max-w-sm">
      {/* El aviso anterior queda detrás, más chico */}
      <div className="absolute inset-x-4 top-0 h-[68px] rounded-2xl bg-white/10 ring-1 ring-inset ring-white/15" />
      <AnimatePresence mode="popLayout">
        <motion.div key={i} initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 14, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.94 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-x-0 top-0 flex items-center gap-3 rounded-2xl bg-white p-4 text-ink shadow-[0_24px_50px_-20px_rgba(0,0,0,0.45)]">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            {(() => { const I = AVISOS[i].icono; return <I className="size-5" />; })()}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold">{AVISOS[i].titulo}</span>
            <span className="block truncate text-[13px] text-muted">{AVISOS[i].texto}</span>
          </span>
          <span className="ml-auto self-start text-[11px] text-subtle">ahora</span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const ENTRADA = 'peer w-full bg-transparent py-3.5 text-[15px] outline-none placeholder:text-subtle';
const CAMBIO = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.18 } };

function CampoIcono({ etiqueta, icono, extremo, children }: { etiqueta: string; icono: ReactNode; extremo?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <span className="flex items-center gap-2.5 rounded-2xl border border-line bg-canvas/60 px-4 text-subtle transition focus-within:bg-white focus-within:border-brand focus-within:text-brand focus-within:ring-4 focus-within:ring-brand/10">
        {icono}
        <span className="flex-1 text-ink">{children}</span>
        {extremo}
      </span>
    </label>
  );
}

/** Formas de fondo del panel de marca, con un movimiento lento y continuo. */
function Decoracion() {
  const flotar = (duracion: number, dx: number, dy: number) => ({
    animate: { x: [0, dx, 0], y: [0, dy, 0] },
    transition: { duration: duracion, repeat: Infinity, ease: 'easeInOut' as const },
  });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <motion.div {...flotar(14, 24, -18)} className="absolute -bottom-40 -right-28 size-[440px] rounded-full bg-brand-dark/60" />
      <motion.div {...flotar(18, -20, 22)} className="absolute -left-24 top-1/3 size-56 rounded-full bg-white/[0.06]" />
      <motion.div {...flotar(11, 14, 16)} className="absolute right-16 top-20 size-24 rounded-full bg-white/15" />
      <motion.svg viewBox="0 0 24 24" fill="none"
        className="absolute -bottom-6 right-6 size-[300px] text-white/[0.09]"
        animate={{ rotate: [-6, 4, -6], y: [0, -12, 0] }} transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}>
        <motion.path d={TRAZO_DIENTE} stroke="currentColor" strokeWidth={0.7} strokeLinejoin="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.4, ease: 'easeInOut', delay: 0.5 }} />
      </motion.svg>
    </div>
  );
}
