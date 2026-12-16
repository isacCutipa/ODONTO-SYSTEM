import {
  ArrowRight, Baby, BadgeCheck, CalendarCheck, ChevronDown, Clock, HeartPulse, LogIn, MapPin, MessageCircle, Phone, ShieldCheck,
  Smile, Sparkles, Stethoscope, Wallet,
} from 'lucide-react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Logo, TRAZO_DIENTE } from '../components/Logo';
import { cx, iniciales } from '../lib/formato';

// ── Datos del consultorio: salen de Configuración (y los doctores, de Usuarios) ──
interface Turno { dia: number; desde: string; hasta: string }
interface DatosWeb {
  nombre: string; direccion: string; distrito: string | null; ciudad: string | null;
  telefono: string | null; whatsapp: string | null; email: string | null; horario: string | null; mapa: string | null;
  turnos: Turno[]; doctores: { id: number; nombre: string; especialidad: string | null; cop: string | null; color: string }[];
}
const VACIO: DatosWeb = { nombre: '', direccion: '', distrito: null, ciudad: null, telefono: null, whatsapp: null, email: null, horario: null, mapa: null, turnos: [], doctores: [] };
const Datos = createContext<DatosWeb>(VACIO);
const useDatos = () => useContext(Datos);

const soloDigitos = (t: string | null) => (t ?? '').replace(/\D/g, '');
function enlaceWhatsApp(d: DatosWeb, texto = `Hola, quisiera separar una cita en ${d.nombre || 'la clínica'}.`) {
  const n = soloDigitos(d.whatsapp);
  return n ? `https://wa.me/${n.length === 9 ? `51${n}` : n}?text=${encodeURIComponent(texto)}` : '#reservar';
}
const lugar = (d: DatosWeb) => [d.direccion, d.distrito, d.ciudad].filter(Boolean).join(', ');
const enlaceMapa = (d: DatosWeb) => d.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lugar(d) + ', Perú')}`;
const telefonos = (d: DatosWeb) => [d.telefono, d.whatsapp].filter(Boolean).join(' · ');

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const ampm = (m: number) => {
  const h = Math.floor(m / 60), mm = m % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};
/** Turnos como [día, desde, hasta] en minutos del día. */
const tramos = (t: Turno[]): [number, number, number][] => t.map((x) => [x.dia, minutos(x.desde), minutos(x.hasta)]);

/** Agrupa los días que tienen el mismo horario: "Lunes a viernes", "Sábados". */
function horarioLegible(turnos: Turno[]) {
  const porDia = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
    d, horas: turnos.filter((t) => t.dia === d).sort((a, b) => a.desde.localeCompare(b.desde)).map((t) => `${ampm(minutos(t.desde))} – ${ampm(minutos(t.hasta))}`),
  })).filter((x) => x.horas.length);
  const grupos: { dias: number[]; horas: string[] }[] = [];
  for (const x of porDia) {
    const ultimo = grupos[grupos.length - 1];
    const seguido = ultimo && (ultimo.dias[ultimo.dias.length - 1] + 1) % 7 === x.d;
    if (ultimo && seguido && ultimo.horas.join() === x.horas.join()) ultimo.dias.push(x.d);
    else grupos.push({ dias: [x.d], horas: x.horas });
  }
  const nombre = (d: number) => DIAS[d].charAt(0).toUpperCase() + DIAS[d].slice(1);
  return grupos.map((g) => ({
    dias: g.dias.length === 1 ? (g.dias[0] === 6 ? 'Sábados' : g.dias[0] === 0 ? 'Domingos' : nombre(g.dias[0]))
      : g.dias.length === 2 ? `${nombre(g.dias[0])} y ${DIAS[g.dias[1]]}` : `${nombre(g.dias[0])} a ${DIAS[g.dias[g.dias.length - 1]]}`,
    horas: g.horas,
  }));
}

const SERVICIOS = [
  { icono: Sparkles, titulo: 'Limpieza y profilaxis', texto: 'Destartraje, pulido y flúor para mantener tus dientes sanos.' },
  { icono: Smile, titulo: 'Resinas estéticas', texto: 'Curaciones del color de tu diente, sin metal.' },
  { icono: HeartPulse, titulo: 'Endodoncia', texto: 'Tratamiento de conductos para salvar el diente y quitar el dolor.' },
  { icono: Stethoscope, titulo: 'Extracciones', texto: 'Simples y de terceras molares, con anestesia y control.' },
  { icono: ShieldCheck, titulo: 'Coronas y prótesis', texto: 'Fijas y removibles para recuperar la función y la estética.' },
  { icono: BadgeCheck, titulo: 'Blanqueamiento', texto: 'Una sonrisa más clara, con evaluación previa.' },
  { icono: CalendarCheck, titulo: 'Implantes', texto: 'Reemplazo de piezas perdidas con evaluación y plan por etapas.' },
  { icono: Baby, titulo: 'Odontopediatría', texto: 'Atención paciente y amable para los más pequeños.' },
];

const PREGUNTAS = [
  ['¿Cuánto cuesta la primera consulta?', 'En la evaluación revisamos pieza por pieza, registramos todo en tu odontograma y te damos el plan con el costo de cada sesión. Escríbenos por WhatsApp para darte el precio vigente.'],
  ['¿Duele una endodoncia?', 'Se hace con anestesia local, así que durante el tratamiento no deberías sentir dolor. Después puede haber una molestia leve por uno o dos días, que se controla con la indicación del doctor.'],
  ['¿Atienden a niños?', 'Sí. Atendemos a toda la familia, incluidos los más pequeños, con paciencia y explicándoles cada paso.'],
  ['¿Puedo pagar con Yape o en cuotas?', 'Aceptamos efectivo, Yape, Plin y tarjeta. En los tratamientos largos puedes pagar por sesiones o en cuotas.'],
  ['¿Me recuerdan la cita?', 'Sí. Te escribimos por WhatsApp antes de tu cita; desde el mismo mensaje puedes confirmar o pedir otra fecha.'],
];

const aparecer = {
  oculto: { opacity: 0, y: 22 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const } },
};
const alVer = { initial: 'oculto', whileInView: 'visible', viewport: { once: true, margin: '-60px' } } as const;

/** Página pública del consultorio. El personal entra desde "Acceso del personal". */
export function Landing() {
  const [datos, setDatos] = useState<DatosWeb>(VACIO);
  useEffect(() => {
    api<DatosWeb>('/publico/web').then((d) => {
      setDatos(d);
      if (d.nombre) document.title = `${d.nombre} · Consultorio odontológico`;
    }).catch(() => { /* sin conexión: la página se ve igual, sin datos de contacto */ });
  }, []);
  return (
    <Datos.Provider value={datos}>
    <div className="min-h-full bg-[#f6f7fb] text-ink">
      <Encabezado />
      <Portada />
      <Servicios />
      <PasoAPaso />
      <Reserva />
      <Preguntas />
      <Pie />
      {/* Botón flotante de WhatsApp en el celular */}
      <a href={enlaceWhatsApp(datos)} target="_blank" rel="noreferrer" aria-label="Reservar por WhatsApp"
        className="fixed bottom-5 right-5 z-40 grid size-14 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_12px_30px_-10px_rgba(37,211,102,0.9)] md:hidden">
        <MessageCircle className="size-6" />
      </a>
    </div>
    </Datos.Provider>
  );
}

// ───────── Barra superior ─────────
function Encabezado() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-[#f6f7fb]/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-5 md:px-8">
        <a href="#inicio"><Logo animado /></a>
        <nav className="ml-auto hidden items-center gap-7 text-sm font-medium text-muted lg:flex">
          <a href="#servicios" className="hover:text-ink">Servicios</a>
          <a href="#como-trabajamos" className="hover:text-ink">Cómo trabajamos</a>
          <a href="#reservar" className="hover:text-ink">Horario</a>
          <a href="#preguntas" className="hover:text-ink">Preguntas</a>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Link to="/login" aria-label="Acceso del personal" title="Acceso del personal"
            className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-muted ring-1 ring-line transition hover:text-ink sm:gap-2 sm:bg-transparent sm:px-4 sm:text-sm sm:ring-0 sm:hover:bg-white">
            <LogIn className="size-4 sm:hidden" /><span className="max-[359px]:hidden sm:hidden">Ingresar</span><span className="hidden sm:inline">Acceso del personal</span>
          </Link>
          <a href="#reservar"
            className="hidden items-center gap-2 whitespace-nowrap rounded-full bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(74,108,216,0.8)] transition hover:bg-brand-dark sm:inline-flex">
            <CalendarCheck className="size-4" /> Reservar cita
          </a>
        </div>
      </div>
    </header>
  );
}

// ───────── Portada en mosaico ─────────
const tile = 'rounded-[26px] bg-white ring-1 ring-line';

function Portada() {
  const d = useDatos();
  const fijo = d.telefono || d.whatsapp;
  return (
    <section id="inicio" className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-5 md:px-8 md:pt-10">
      <motion.div initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.07 } } }}
        className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-6">
        {/* Lema */}
        <motion.div variants={aparecer} className={cx(tile, 'col-span-2 flex flex-col justify-between gap-8 p-6 md:p-8 lg:col-span-3 lg:row-span-2')}>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand">
            <MapPin className="size-3.5" /> Consultorio odontológico{d.ciudad ? ` · ${d.ciudad}` : ''}
          </span>
          <div>
            <h1 className="text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] md:text-[56px]">
              La sonrisa perfecta <span className="font-logo font-normal text-brand">a tu alcance</span>
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted md:text-base">
              Odontología familiar con odontograma digital, plan claro por sesiones y recordatorios por WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a href="#reservar" className="group inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-white transition hover:bg-black">
              Reserva tu cita <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </a>
            {fijo && (
              <a href={`tel:${soloDigitos(fijo)}`}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-canvas px-5 text-[15px] font-semibold transition hover:bg-brand-soft">
                <Phone className="size-4 text-brand" /> {fijo}
              </a>
            )}
          </div>
        </motion.div>

        {/* Odontograma en vivo */}
        <motion.div variants={aparecer} className={cx(tile, 'col-span-2 flex flex-col p-5 lg:col-span-3')}>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold">Tu odontograma, en digital</span>
            <span className="flex items-center gap-3 text-[11px] text-muted">
              <span className="flex items-center gap-1"><i className="size-2 rounded-[2px] bg-[#E5484D]" /> Por tratar</span>
              <span className="flex items-center gap-1"><i className="size-2 rounded-[2px] bg-[#2563EB]" /> Tratado</span>
            </span>
          </div>
          <OdontogramaVivo />
          <p className="text-xs text-muted">Registramos cada pieza en tu primera visita y lo actualizamos en cada sesión.</p>
        </motion.div>

        {/* Abierto ahora */}
        <motion.div variants={aparecer} className="col-span-1 lg:col-span-2"><AbiertoAhora /></motion.div>

        {/* Pagos */}
        <motion.div variants={aparecer} className="col-span-1 flex flex-col justify-between rounded-[26px] bg-ink p-5 text-white">
          <Wallet className="size-5 text-white/60" />
          <div>
            <p className="text-[11px] text-white/60">Paga con</p>
            <p className="text-[15px] font-bold leading-snug">Yape · Plin · Tarjeta</p>
          </div>
        </motion.div>

        {/* Doctores y servicios */}
        {d.doctores.slice(0, 4).map((doc, k) => (
          <motion.div key={doc.id} variants={aparecer} className={cx(tile, 'col-span-2 flex items-center gap-4 p-5 sm:col-span-1 lg:col-span-2')}>
            <span className={cx('grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br text-lg font-semibold text-white', k % 2 ? 'from-brand-claro to-brand-soft' : 'from-brand to-brand-claro')}>
              {iniciales(doc.nombre)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold">{doc.nombre}</p>
              <p className="truncate text-xs text-muted">{doc.especialidad || 'Cirujano dentista'}</p>
              {doc.cop && <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand"><BadgeCheck className="size-3" /> COP {doc.cop}</p>}
            </div>
          </motion.div>
        ))}
        <motion.a variants={aparecer} href="#servicios" whileHover={{ y: -3 }}
          className="group col-span-2 flex flex-col justify-between gap-4 rounded-[26px] bg-brand p-5 text-white lg:col-span-2">
          <div className="flex -space-x-2">
            {SERVICIOS.slice(0, 5).map((s) => (
              <span key={s.titulo} className="grid size-9 place-items-center rounded-full bg-white/15 ring-2 ring-brand"><s.icono className="size-4" /></span>
            ))}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] text-white/70">{SERVICIOS.length} servicios</p>
              <p className="text-[15px] font-bold leading-snug">De la limpieza al implante</p>
            </div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </div>
        </motion.a>
      </motion.div>
    </section>
  );
}

/** Mini odontograma que se va marcando solo: aparecen caries en rojo y luego pasan a azul. */
function OdontogramaVivo() {
  // estado por pieza: 0 sana, 1 por tratar, 2 tratada
  const inicial = () => Array.from({ length: 32 }, (_, i) => ([3, 20, 27].includes(i) ? 2 : [9, 17].includes(i) ? 1 : 0));
  const [estados, setEstados] = useState<number[]>(inicial);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setEstados((e) => e.map((_, i) => ([3, 9, 13, 20, 27].includes(i) ? 2 : [6, 17, 24].includes(i) ? 1 : 0)));
      return;
    }
    const t = setInterval(() => {
      setEstados((prev) => {
        const sig = [...prev];
        const rojas = sig.flatMap((v, i) => (v === 1 ? [i] : []));
        // Si hay muchas por tratar, se trata una; si no, aparece una nueva caries
        if (rojas.length > 2 || (rojas.length && Math.random() < 0.5)) sig[rojas[Math.floor(Math.random() * rojas.length)]] = 2;
        else {
          const sanas = sig.flatMap((v, i) => (v === 0 ? [i] : []));
          if (sanas.length < 20) return inicial(); // vuelve a empezar
          sig[sanas[Math.floor(Math.random() * sanas.length)]] = 1;
        }
        return sig;
      });
    }, 650);
    return () => clearInterval(t);
  }, []);
  const color = (v: number) => (v === 1 ? '#E5484D' : v === 2 ? '#2563EB' : '#FFFFFF');
  return (
    <>
    <svg viewBox="0 0 348 92" className="my-4 w-full flex-1" aria-label="Ejemplo de odontograma digital" role="img">
      <line x1="174" y1="2" x2="174" y2="90" stroke="#D5DBE6" />
      <line x1="2" y1="46" x2="346" y2="46" stroke="#D5DBE6" />
      {estados.map((v, i) => {
        const fila = Math.floor(i / 16), col = i % 16;
        const x = 4 + col * 21 + (col > 7 ? 4 : 0), y = fila ? 56 : 6, s = 17;
        const anterior = col >= 5 && col <= 10;
        const cara = (i * 7) % 5; // qué cara se marca
        const caras = anterior
          ? [`M${x} ${y}h${s}l-${s / 2} ${s / 2}z`, `M${x + s} ${y}v${s}l-${s / 2} -${s / 2}z`, `M${x} ${y + s}h${s}l-${s / 2} -${s / 2}z`, `M${x} ${y}l${s / 2} ${s / 2}l-${s / 2} ${s / 2}z`]
          : [`M${x} ${y}h${s}l-5 5h-${s - 10}z`, `M${x + s} ${y}v${s}l-5 -5v-${s - 10}z`, `M${x} ${y + s}h${s}l-5 -5h-${s - 10}z`, `M${x} ${y}l5 5v${s - 10}l-5 5z`, `M${x + 5} ${y + 5}h${s - 10}v${s - 10}h-${s - 10}z`];
        return (
          <g key={i}>
            {caras.map((d, k) => (
              <motion.path key={k} d={d} stroke="#94A3B3" strokeWidth={0.8}
                animate={{ fill: k === cara % caras.length ? color(v) : '#FFFFFF' }} transition={{ duration: 0.45 }} />
            ))}
          </g>
        );
      })}
    </svg>
    <div className="mb-3 grid grid-cols-3 gap-2">
      {[{ t: 'Por tratar', n: estados.filter((v) => v === 1).length, c: 'text-[#E5484D]' },
        { t: 'Tratadas', n: estados.filter((v) => v === 2).length, c: 'text-[#2563EB]' },
        { t: 'Sanas', n: estados.filter((v) => v === 0).length, c: 'text-ink' }].map((x) => (
        <div key={x.t} className="rounded-2xl bg-canvas px-3 py-2">
          <motion.p key={x.n} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className={cx('text-lg font-extrabold tabular-nums', x.c)}>{x.n}</motion.p>
          <p className="text-[11px] text-muted">{x.t}</p>
        </div>
      ))}
    </div>
    </>
  );
}

/** "Abierto ahora" calculado con la hora de Lima y el horario real. */
function estadoAtencion(turnos: Turno[], ahora = new Date()) {
  const TURNOS = tramos(turnos);
  if (!TURNOS.length) return { abierto: false, detalle: '', sinHorario: true };
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(ahora);
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(partes.find((p) => p.type === 'weekday')!.value);
  const min = Number(partes.find((p) => p.type === 'hour')!.value) * 60 + Number(partes.find((p) => p.type === 'minute')!.value);
  const texto = ampm;
  const actual = TURNOS.find(([d, a, b]) => d === dia && min >= a && min < b);
  if (actual) return { abierto: true, detalle: `Cierra a las ${texto(actual[2])}` };
  for (let k = 0; k < 8; k++) {
    const d = (dia + k) % 7;
    const sig = TURNOS.filter(([x, a]) => x === d && (k > 0 || a > min)).sort((p, q) => p[1] - q[1])[0];
    if (sig) return { abierto: false, detalle: `Abre ${k === 0 ? 'hoy' : k === 1 ? 'mañana' : `el ${DIAS[d]}`} a las ${texto(sig[1])}` };
  }
  return { abierto: false, detalle: '' };
}

/** Se recalcula cada 30 segundos y cuando llega el horario. */
function useEstado() {
  const { turnos } = useDatos();
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  return estadoAtencion(turnos);
}

function AbiertoAhora() {
  const e = useEstado();
  return (
    <a href="#reservar" className={cx('flex h-full flex-col justify-between gap-4 rounded-[26px] p-5 ring-1 transition hover:-translate-y-0.5',
      e.abierto ? 'bg-ok-soft ring-ok/20' : 'bg-white ring-line')}>
      <span className="flex items-center gap-2">
        <span className="relative flex size-2.5">
          {e.abierto && <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />}
          <span className={cx('relative inline-flex size-2.5 rounded-full', e.abierto ? 'bg-ok' : 'bg-subtle')} />
        </span>
        <span className={cx('text-[13px] font-bold', e.abierto ? 'text-ok' : 'text-muted')}>{e.abierto ? 'Abierto ahora' : 'Cerrado ahora'}</span>
      </span>
      <div>
        <Clock className={cx('mb-1 size-5', e.abierto ? 'text-ok' : 'text-subtle')} />
        <p className="text-[15px] font-bold leading-snug">{'sinHorario' in e ? 'Consulta nuestro horario' : e.detalle}</p>
      </div>
    </a>
  );
}

// ───────── Servicios ─────────
function Servicios() {
  return (
    <Seccion id="servicios" etiqueta="Servicios" titulo="Todo para tu salud bucal, en un solo lugar">
      <motion.ul {...alVer} variants={{ visible: { transition: { staggerChildren: 0.05 } } }} className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {SERVICIOS.map((s) => (
          <motion.li key={s.titulo} variants={aparecer} whileHover={{ y: -4 }}
            className="group rounded-3xl bg-white p-4 ring-1 ring-line transition-shadow hover:shadow-[0_18px_40px_-24px_rgba(30,40,90,0.35)] md:p-5">
            <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white"><s.icono className="size-5" /></span>
            <h3 className="mt-4 text-[14px] font-bold md:text-[15px]">{s.titulo}</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted md:text-[13px]">{s.texto}</p>
          </motion.li>
        ))}
      </motion.ul>
    </Seccion>
  );
}

// ───────── Paso a paso: la sonrisa se arma con el scroll ─────────
const PASOS = [
  { titulo: 'Evaluación', texto: 'Revisamos pieza por pieza y lo registramos en tu odontograma digital. Sabrás exactamente qué tienes.' },
  { titulo: 'Plan por sesiones', texto: 'Te mostramos qué se hará en cada sesión, cuánto dura y cuánto cuesta. Sin sorpresas.' },
  { titulo: 'Tratamiento', texto: 'En cada cita avanzamos tu plan: lo que estaba en rojo pasa a azul.' },
  { titulo: 'Sonrisa lista', texto: 'Controles y recordatorios por WhatsApp para que no se te pase ninguna cita.' },
];

function PasoAPaso() {
  const ref = useRef<HTMLElement>(null);
  const [paso, setPaso] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => setPaso(Math.min(PASOS.length - 1, Math.max(0, Math.floor(v * PASOS.length)))));

  return (
    <section ref={ref} id="como-trabajamos" className="relative h-[340vh] scroll-mt-16">
      <div className="sticky top-[64px] flex h-[calc(100svh-64px)] items-center">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 sm:px-5 md:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <div className="order-2 lg:order-1">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Cómo trabajamos</p>
            <h2 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.03em] md:text-[40px]">
              Así cuidamos tu sonrisa, <span className="font-logo font-normal text-brand">paso a paso</span>
            </h2>
            {/* Computadora: la lista completa con la etapa activa resaltada */}
            <ol className="mt-7 hidden space-y-2 lg:block">
              {PASOS.map((p, i) => (
                <li key={p.titulo} className={cx('relative flex gap-4 rounded-2xl p-4 transition-all duration-500', i === paso ? 'bg-white shadow-[0_18px_40px_-28px_rgba(30,40,90,0.45)] ring-1 ring-line' : 'opacity-45')}>
                  <span className={cx('grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors duration-500',
                    i < paso ? 'bg-ok text-white' : i === paso ? 'bg-brand text-white' : 'bg-canvas text-muted')}>
                    {i < paso ? '✓' : i + 1}
                  </span>
                  <div>
                    <p className="font-bold">{p.titulo}</p>
                    <AnimatePresence initial={false}>
                      {i === paso && (
                        <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden text-sm leading-relaxed text-muted">{p.texto}</motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                </li>
              ))}
            </ol>
            {/* Celular: solo la etapa activa, con puntos de avance */}
            <div className="mt-4 lg:hidden">
              <div className="mb-2 flex gap-1.5">
                {PASOS.map((p, i) => <span key={p.titulo} className={cx('h-1.5 flex-1 rounded-full transition-colors duration-500', i <= paso ? 'bg-brand' : 'bg-line')} />)}
              </div>
              <AnimatePresence mode="wait">
                <motion.div key={paso} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                  <p className="font-bold"><span className="text-brand">{paso + 1}.</span> {PASOS[paso].titulo}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{PASOS[paso].texto}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <div className="order-1 lg:order-2"><EscenaSonrisa paso={paso} /></div>
        </div>
      </div>
    </section>
  );
}

// ── Sonrisa realista vista de frente ──
// Geometría: cada pieza visible con su forma (incisivo, canino, premolar), ubicada sobre el arco de la sonrisa.
type PiezaVista = { fdi: number; x: number; y: number; w: number; h: number; tipo: 'incisivo' | 'canino' | 'premolar'; arriba: boolean };

const ANCHOS_SUP = [31, 24, 23, 20, 18];
const ALTOS_SUP = [54, 46, 50, 40, 35];
const ANCHOS_INF = [19, 19, 21, 21, 20];
const ALTOS_INF = [30, 30, 33, 30, 27];
const TIPO: PiezaVista['tipo'][] = ['incisivo', 'incisivo', 'canino', 'premolar', 'premolar'];

function geometriaSonrisa(): PiezaVista[] {
  const piezas: PiezaVista[] = [];
  for (const arriba of [false, true]) {
    const anchos = arriba ? ANCHOS_SUP : ANCHOS_INF, altos = arriba ? ALTOS_SUP : ALTOS_INF;
    for (const lado of [-1, 1]) {
      let borde = 200;
      anchos.forEach((w0, k) => {
        const d = Math.abs(borde - 200) + w0 / 2; // distancia del centro de la pieza al centro de la boca
        const f = 1 - Math.pow(d / 175, 2) * 0.45; // las de los costados se ven más angostas (perspectiva)
        const w = w0 * f, h = altos[k] * (1 - Math.pow(d / 175, 2) * 0.3);
        const x = lado < 0 ? borde - w : borde;
        borde = lado < 0 ? x - 1.2 : x + w + 1.2;
        // El cuadrante: arriba 1x (lado del paciente derecho = izquierda en pantalla) y 2x; abajo 4x y 3x
        const fdi = (arriba ? (lado < 0 ? 10 : 20) : lado < 0 ? 40 : 30) + k + 1;
        const y = arriba ? 104 + Math.pow(d / 170, 2) * 16 : 214 - Math.pow(d / 165, 2) * 46 - h;
        piezas.push({ fdi, x, y, w, h, tipo: TIPO[k], arriba });
      });
    }
  }
  return piezas;
}
const SONRISA = geometriaSonrisa();

/** Contorno de la corona: borde incisal redondeado; el canino termina en punta. */
function coronaPath({ x, y, w, h, tipo, arriba }: PiezaVista) {
  const r = Math.min(7, w * 0.3);
  if (arriba) {
    const b = y + h;
    if (tipo === 'canino') return `M${x} ${y}V${b - h * 0.32}Q${x + w * 0.18} ${b - 2} ${x + w / 2} ${b}Q${x + w * 0.82} ${b - 2} ${x + w} ${b - h * 0.32}V${y}Z`;
    return `M${x} ${y}V${b - r}Q${x + 0.5} ${b} ${x + r} ${b}H${x + w - r}Q${x + w - 0.5} ${b} ${x + w} ${b - r}V${y}Z`;
  }
  const t = y;
  if (tipo === 'canino') return `M${x} ${y + h}V${t + h * 0.3}Q${x + w * 0.18} ${t + 2} ${x + w / 2} ${t}Q${x + w * 0.82} ${t + 2} ${x + w} ${t + h * 0.3}V${y + h}Z`;
  return `M${x} ${y + h}V${t + r}Q${x + 0.5} ${t} ${x + r} ${t}H${x + w - r}Q${x + w - 0.5} ${t} ${x + w} ${t + r}V${y + h}Z`;
}

/** Encía festoneada: sube sobre cada pieza y baja entre ellas (papilas). */
function enciaPath(arriba: boolean) {
  const filas = SONRISA.filter((p) => p.arriba === arriba).sort((a, b) => a.x - b.x);
  let d = arriba ? 'M30 60' : 'M30 260';
  const linea = (p: PiezaVista) => (arriba ? p.y : p.y + p.h);
  d += ` L${filas[0].x - 6} ${linea(filas[0]) + (arriba ? 6 : -6)}`;
  filas.forEach((p) => {
    const l = linea(p);
    d += ` Q${p.x + p.w / 2} ${l + (arriba ? -9 : 9)} ${p.x + p.w + 0.6} ${l + (arriba ? 5 : -5)}`;
  });
  const ult = filas[filas.length - 1];
  d += ` L${ult.x + ult.w + 6} ${linea(ult) + (arriba ? 6 : -6)} L370 ${arriba ? 60 : 260} Z`;
  return d;
}

// Hallazgos y plan: qué pieza, dónde está la lesión y en qué sesión se trata
const HALLAZGOS = [
  { fdi: 11, dx: 0.68, dy: 0.62, sesion: 1, que: 'Caries' },
  { fdi: 22, dx: 0.35, dy: 0.55, sesion: 1, que: 'Caries' },
  { fdi: 14, dx: 0.5, dy: 0.6, sesion: 2, que: 'Caries profunda' },
  { fdi: 32, dx: 0.5, dy: 0.45, sesion: 3, que: 'Caries' },
  { fdi: 44, dx: 0.5, dy: 0.5, sesion: 3, que: 'Mancha' },
];
const SESIONES = [
  { n: 1, texto: 'Resinas' },
  { n: 2, texto: 'Endodoncia' },
  { n: 3, texto: 'Resinas y control' },
];
const BOCA = 'M58 132 C118 104 282 104 342 132 C306 226 94 226 58 132 Z';
const LABIO_SUP = 'M30 132 C78 80 150 74 200 92 C250 74 322 80 370 132 L342 132 C282 104 118 104 58 132 Z';
const LABIO_INF = 'M58 132 C94 226 306 226 342 132 L370 132 C338 262 62 262 30 132 Z';

function EscenaSonrisa({ paso }: { paso: number }) {
  const pieza = (fdi: number) => SONRISA.find((p) => p.fdi === fdi)!;
  const punto = (h: (typeof HALLAZGOS)[number]) => { const p = pieza(h.fdi); return { x: p.x + p.w * h.dx, y: p.y + p.h * h.dy }; };
  // Las etiquetas del escáner: las de arriba van encima de la boca y las de abajo debajo
  const etiqueta = (h: (typeof HALLAZGOS)[number], k: number) => {
    const arriba = pieza(h.fdi).arriba;
    // Se ordenan por posición en pantalla para que las líneas guía no se crucen
    const orden = HALLAZGOS.filter((x) => pieza(x.fdi).arriba === arriba).sort((p, q) => pieza(p.fdi).x - pieza(q.fdi).x);
    const j = orden.indexOf(h);
    const xs = arriba ? [72, 200, 326] : [48, 352];
    return { x: xs[j] ?? 200, y: arriba ? 34 : 218, k };
  };
  const colorHallazgo = paso === 0 ? '#E5484D' : paso === 1 ? '#4a6cd8' : '#15803d';
  const sano = paso >= 2;

  return (
    <div className="relative mx-auto aspect-[4/3] w-full max-w-[560px] overflow-hidden rounded-[32px] bg-gradient-to-b from-[#fbfcff] to-[#eef2fb] ring-1 ring-line max-lg:max-h-[46svh]">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(#dfe5f1_1px,transparent_1px)] [background-size:16px_16px] opacity-70" />
      <svg viewBox="0 0 400 300" className="absolute inset-0 size-full" role="img" aria-label={`Etapa ${paso + 1}: ${PASOS[paso].titulo}`}>
        <defs>
          <linearGradient id="esmalte" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" /><stop offset="0.55" stopColor="#FBF8F1" /><stop offset="1" stopColor="#EFE8DA" />
          </linearGradient>
          <linearGradient id="esmalteInf" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#F4EFE4" /><stop offset="1" stopColor="#FFFFFF" />
          </linearGradient>
          <linearGradient id="encia" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E98C93" /><stop offset="1" stopColor="#F4AEB2" />
          </linearGradient>
          <linearGradient id="enciaInf" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#E98C93" /><stop offset="1" stopColor="#F4AEB2" />
          </linearGradient>
          <linearGradient id="labio" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E7838A" /><stop offset="1" stopColor="#C9606A" />
          </linearGradient>
          <linearGradient id="labioInf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#D06A73" /><stop offset="0.6" stopColor="#E88E95" /><stop offset="1" stopColor="#D9767E" />
          </linearGradient>
          <radialGradient id="interior" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#7A2E3A" /><stop offset="1" stopColor="#3E1219" />
          </radialGradient>
          <radialGradient id="lesion">
            <stop offset="0" stopColor="#4A2C1C" /><stop offset="0.6" stopColor="#7B5232" stopOpacity="0.9" /><stop offset="1" stopColor="#9C7550" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="brillo" x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.95" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="haz" x1="0" x2="1">
            <stop offset="0" stopColor="#4a6cd8" stopOpacity="0" /><stop offset="0.5" stopColor="#6f8cff" stopOpacity="0.35" /><stop offset="1" stopColor="#4a6cd8" stopOpacity="0" />
          </linearGradient>
          <clipPath id="boca"><path d={BOCA} /></clipPath>
          <clipPath id="dientes">{SONRISA.map((p) => <path key={p.fdi} d={coronaPath(p)} />)}</clipPath>
        </defs>

        {/* Marco de escáner en las esquinas */}
        <g stroke="#4a6cd8" strokeWidth={2} strokeLinecap="round" fill="none" opacity={paso === 0 ? 0.9 : 0.25} style={{ transition: 'opacity .5s' }}>
          <path d="M26 58V44H40M374 58V44H360M26 238V252H40M374 238V252H360" />
        </g>

        {/* La boca: interior, dientes de abajo, encía, dientes de arriba */}
        <motion.g animate={{ scale: paso === 3 ? 1.04 : 1 }} transition={{ type: 'spring', stiffness: 120, damping: 14 }} style={{ transformOrigin: '200px 150px' }}>
          <g clipPath="url(#boca)">
            <rect x="40" y="90" width="320" height="150" fill="url(#interior)" />
            <path d="M120 196 Q200 236 280 196 Q200 214 120 196Z" fill="#C55B6A" opacity={0.75} />
            {SONRISA.filter((p) => !p.arriba).map((p) => <Corona key={p.fdi} p={p} sano={sano} final={paso === 3} />)}
            <path d={enciaPath(false)} fill="url(#enciaInf)" />
            {SONRISA.filter((p) => p.arriba).map((p) => <Corona key={p.fdi} p={p} sano={sano} final={paso === 3} />)}
            <path d={enciaPath(true)} fill="url(#encia)" />

            {/* Lesiones de caries: se ven reales; desaparecen al tratarlas */}
            {HALLAZGOS.map((h, k) => {
              const { x, y } = punto(h);
              return (
                <motion.ellipse key={h.fdi} cx={x} cy={y} rx={pieza(h.fdi).w * 0.2} ry={pieza(h.fdi).w * 0.17} fill="url(#lesion)"
                  initial={false} animate={{ opacity: sano ? 0 : 1, scale: sano ? 0.4 : 1 }}
                  transition={{ duration: 0.6, delay: sano && paso === 2 ? (h.sesion - 1) * 0.45 + 0.2 : 0.1 * k }} style={{ transformOrigin: `${x}px ${y}px` }} />
              );
            })}

            {/* Destello de brillo que cruza los dientes al final */}
            <g clipPath="url(#dientes)">
              <AnimatePresence>
                {paso === 3 && (
                  <motion.rect key="brillo" y={90} width={60} height={140} fill="url(#brillo)" transform="skewX(-18)"
                    initial={{ x: -40 }} animate={{ x: [-40, 460] }} transition={{ duration: 1.4, delay: 0.5, repeat: Infinity, repeatDelay: 1.6, ease: 'easeInOut' }} />
                )}
              </AnimatePresence>
            </g>

            {/* 1. Haz del escáner */}
            <AnimatePresence>
              {paso === 0 && (
                <motion.g key="scan" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <motion.rect y={92} width={70} height={140} fill="url(#haz)" animate={{ x: [24, 306, 24] }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} />
                  <motion.rect y={92} width={2} height={140} fill="#8ea6ff" animate={{ x: [58, 340, 58] }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} />
                </motion.g>
              )}
            </AnimatePresence>
          </g>
          <path d={LABIO_SUP} fill="url(#labio)" />
          <path d={LABIO_INF} fill="url(#labioInf)" />
          <path d="M156 220 Q200 230 244 220" stroke="#fff" strokeOpacity={0.35} strokeWidth={4} strokeLinecap="round" fill="none" />
          <path d="M150 88 Q175 82 192 92" stroke="#fff" strokeOpacity={0.3} strokeWidth={2.5} strokeLinecap="round" fill="none" />
        </motion.g>

        {/* Capa de diagnóstico: anillo en la pieza, línea guía y etiqueta */}
        <AnimatePresence>
          {paso <= 2 && HALLAZGOS.map((h, k) => {
            const { x, y } = punto(h);
            const e = etiqueta(h, k);
            const texto = paso === 0 ? `${h.fdi} · ${h.que}` : paso === 1 ? `${h.fdi} · Sesión ${h.sesion}` : `${h.fdi} · Listo`;
            const ancho = texto.length * 5.6 + 18;
            const retraso = paso === 0 ? 0.6 + k * 0.18 : paso === 2 ? (h.sesion - 1) * 0.45 : k * 0.06;
            return (
              <motion.g key={`hud-${h.fdi}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: retraso }}>
                <motion.path d={`M${x} ${y}L${x} ${e.y + (e.y < 150 ? 10 : -10)}L${e.x} ${e.y + (e.y < 150 ? 10 : -10)}`} fill="none"
                  stroke={colorHallazgo} strokeWidth={1} strokeDasharray="3 3" initial={{ pathLength: 0 }} animate={{ pathLength: 1, stroke: colorHallazgo }}
                  transition={{ duration: 0.5, delay: retraso }} />
                <motion.circle cx={x} cy={y} r={7} fill="none" strokeWidth={1.6} animate={{ stroke: colorHallazgo, r: paso === 0 ? [7, 10, 7] : 7 }}
                  transition={{ r: { duration: 1.6, repeat: Infinity }, stroke: { duration: 0.4, delay: retraso } }} />
                {paso === 1 && (
                  <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: retraso }} style={{ transformOrigin: `${x}px ${y}px` }}>
                    <circle cx={x} cy={y} r={6} fill="#4a6cd8" />
                    <text x={x} y={y + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={8} fontWeight={800} fill="#fff">{h.sesion}</text>
                  </motion.g>
                )}
                <g transform={`translate(${e.x - ancho / 2} ${e.y - 9})`}>
                  <motion.rect width={ancho} height={19} rx={9.5} animate={{ fill: paso === 0 ? '#FDECEC' : paso === 1 ? '#E8EEFC' : '#E5F5EA' }} />
                  <motion.text x={ancho / 2} y={10} textAnchor="middle" dominantBaseline="central" fontSize={9.5} fontWeight={700}
                    animate={{ fill: paso === 0 ? '#C2333A' : paso === 1 ? '#3A58BE' : '#15803D' }}>{texto}</motion.text>
                </g>
              </motion.g>
            );
          })}
        </AnimatePresence>

        {/* 4. Destellos */}
        <AnimatePresence>
          {paso === 3 && [[78, 70, 9], [326, 60, 11], [200, 40, 8], [352, 196, 7], [52, 196, 6]].map(([x, y, r], k) => (
            <motion.path key={k} d={`M${x} ${y - r}C${x + 1} ${y - 2} ${x + 2} ${y - 1} ${x + r} ${y}C${x + 2} ${y + 1} ${x + 1} ${y + 2} ${x} ${y + r}C${x - 1} ${y + 2} ${x - 2} ${y + 1} ${x - r} ${y}C${x - 2} ${y - 1} ${x - 1} ${y - 2} ${x} ${y - r}Z`}
              fill={k % 2 ? '#9fb0ee' : '#4a6cd8'} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.3, 1], opacity: 1, rotate: [0, 90] }} exit={{ opacity: 0 }}
              transition={{ delay: 0.5 + k * 0.12, duration: 0.7 }} style={{ transformOrigin: `${x}px ${y}px` }} />
          ))}
        </AnimatePresence>
      </svg>

      {/* Etiqueta de cada etapa, abajo */}
      <div className="absolute inset-x-3 bottom-3 md:inset-x-5 md:bottom-4">
        <AnimatePresence mode="wait">
          {paso === 0 && (
            <motion.div key="e0" {...cambioEtiqueta} className="flex flex-wrap gap-2">
              <Chip tono="rojo">{HALLAZGOS.length} hallazgos</Chip><Chip>Odontograma guardado</Chip>
            </motion.div>
          )}
          {(paso === 1 || paso === 2) && (
            <motion.div key="e12" {...cambioEtiqueta} className="grid grid-cols-3 gap-1.5 md:gap-2">
              {SESIONES.map((s, k) => (
                <motion.div key={s.n} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.1 }}
                  className={cx('rounded-xl px-2.5 py-1.5 ring-1 backdrop-blur transition-colors duration-500 md:px-3 md:py-2', paso === 2 ? 'bg-ok-soft/90 ring-ok/20' : 'bg-white/90 ring-brand/20')}>
                  <p className={cx('flex items-center justify-between text-[10px] font-bold uppercase tracking-wide md:text-[11px]', paso === 2 ? 'text-ok' : 'text-brand')}>
                    Sesión {s.n} {paso === 2 && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4 + k * 0.45 }}>✓</motion.span>}
                  </p>
                  <p className="truncate text-[11px] font-semibold md:text-xs">{s.texto}</p>
                </motion.div>
              ))}
            </motion.div>
          )}
          {paso === 3 && (
            <motion.div key="e3" {...cambioEtiqueta} className="flex flex-wrap items-center gap-2">
              <Chip tono="ok">Lista para sonreír</Chip>
              <Chip><MessageCircle className="size-3.5 text-[#128C7E]" /> Control en 6 meses</Chip>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Una corona con esmalte degradado, sombra entre piezas y un reflejo de luz. */
function Corona({ p, sano, final }: { p: PiezaVista; sano: boolean; final: boolean }) {
  const d = coronaPath(p);
  const rx = p.x + p.w * 0.3, ry = p.arriba ? p.y + p.h * 0.45 : p.y + p.h * 0.5;
  return (
    <g>
      <path d={d} fill={p.arriba ? 'url(#esmalte)' : 'url(#esmalteInf)'} stroke="#D9D0BF" strokeWidth={0.7} />
      {/* Blanqueamiento al final: una capa clara que aparece */}
      <motion.path d={d} fill="#ffffff" initial={false} animate={{ opacity: final ? 0.55 : 0 }} transition={{ duration: 0.8 }} />
      <ellipse cx={rx} cy={ry} rx={p.w * 0.12} ry={p.h * 0.22} fill="#fff" opacity={sano ? 0.85 : 0.7} />
    </g>
  );
}

const cambioEtiqueta = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.25 } };

function Chip({ tono, children }: { tono?: 'rojo' | 'ok'; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1',
      tono === 'rojo' ? 'bg-[#fdecec] text-[#c2333a] ring-[#E5484D]/20' : tono === 'ok' ? 'bg-ok-soft text-ok ring-ok/20' : 'bg-white text-muted ring-line')}>
      {children}
    </span>
  );
}

// ───────── Reserva rápida + horario + mapa ─────────
const MOTIVOS = ['Evaluación', 'Limpieza', 'Dolor de muela', 'Resina', 'Endodoncia', 'Extracción', 'Otro'];
const TURNOS_PREF = ['Mañana', 'Tarde', 'Sábado'];

function Reserva() {
  const d = useDatos();
  const horario = horarioLegible(d.turnos);
  const [motivo, setMotivo] = useState('Evaluación');
  const [turno, setTurno] = useState('Mañana');
  const [nombre, setNombre] = useState('');
  const mensaje = `Hola, ${nombre.trim() ? `soy ${nombre.trim()}. ` : ''}quisiera una cita para ${motivo.toLowerCase()}, de preferencia ${turno === 'Sábado' ? 'el sábado' : `en la ${turno.toLowerCase()}`}.`;

  return (
    <section id="reservar" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-5 md:px-8">
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <motion.div {...alVer} variants={aparecer} className="rounded-[28px] bg-white p-6 ring-1 ring-line md:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Reserva rápida</p>
          <h2 className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.03em] md:text-[32px]">Separa tu cita en un minuto</h2>
          <p className="mt-1 text-sm text-muted">Elige, y te abrimos WhatsApp con el mensaje listo. Te confirmamos el horario.</p>

          <Grupo titulo="¿Para qué?">
            {MOTIVOS.map((m) => <Opcion key={m} activa={motivo === m} onClick={() => setMotivo(m)}>{m}</Opcion>)}
          </Grupo>
          <Grupo titulo="¿Cuándo prefieres?">
            {TURNOS_PREF.map((t) => <Opcion key={t} activa={turno === t} onClick={() => setTurno(t)}>{t}</Opcion>)}
          </Grupo>
          <label className="mt-5 block">
            <span className="mb-1.5 block text-[13px] font-semibold">Tu nombre <span className="font-normal text-muted">(opcional)</span></span>
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="María Quispe"
              className="w-full rounded-xl border border-line bg-canvas/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10" />
          </label>
          <div className="mt-5 rounded-2xl bg-[#EFE7DD] p-3">
            <p className="ml-auto max-w-[92%] rounded-xl rounded-tr-sm bg-[#D9FDD3] px-3 py-2 text-[13px] leading-relaxed">{mensaje}</p>
          </div>
          <a href={enlaceWhatsApp(d, mensaje)} target="_blank" rel="noreferrer"
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1fa855] text-[15px] font-semibold text-white transition hover:bg-[#178a45]">
            <MessageCircle className="size-5" /> Enviar por WhatsApp
          </a>
        </motion.div>

        <div className="grid gap-4">
          <motion.div {...alVer} variants={aparecer} className="rounded-[28px] bg-white p-6 ring-1 ring-line">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Horario</p>
              <EstadoCorto />
            </div>
            <ul className="mt-4 space-y-4">
              {!horario.length && d.horario && <li className="flex gap-3"><Clock className="mt-0.5 size-5 shrink-0 text-brand" /><p className="font-semibold">{d.horario}</p></li>}
              {horario.map((h) => (
                <li key={h.dias} className="flex gap-3">
                  <Clock className="mt-0.5 size-5 shrink-0 text-brand" />
                  <div><p className="font-semibold">{h.dias}</p>{h.horas.map((x) => <p key={x} className="text-sm text-muted">{x}</p>)}</div>
                </li>
              ))}
            </ul>
            <div className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">
              <p className="flex gap-3"><MapPin className="size-5 shrink-0 text-brand" /><span><b className="font-semibold">{d.direccion}</b><br /><span className="text-muted">{[d.distrito, d.ciudad].filter(Boolean).join(', ')}</span></span></p>
              {telefonos(d) && <p className="flex gap-3"><Phone className="size-5 shrink-0 text-brand" /><span>{telefonos(d)}</span></p>}
            </div>
          </motion.div>
          <motion.a {...alVer} variants={aparecer} href={enlaceMapa(d)} target="_blank" rel="noreferrer"
            className="group relative min-h-[220px] overflow-hidden rounded-[28px] bg-white ring-1 ring-line">
            <iframe title="Mapa del consultorio" loading="lazy" referrerPolicy="no-referrer-when-downgrade"
              src={`https://www.google.com/maps?q=${encodeURIComponent(lugar(d) + ', Perú')}&z=16&output=embed`}
              className="pointer-events-none absolute inset-0 size-full border-0" />
            <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold shadow-lg transition group-hover:bg-brand group-hover:text-white">
              <MapPin className="size-4" /> Cómo llegar
            </span>
          </motion.a>
        </div>
      </div>
    </section>
  );
}

function EstadoCorto() {
  const e = useEstado();
  if ('sinHorario' in e) return null;
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold', e.abierto ? 'bg-ok-soft text-ok' : 'bg-canvas text-muted')}>
      <span className={cx('size-1.5 rounded-full', e.abierto ? 'bg-ok' : 'bg-subtle')} /> {e.abierto ? 'Abierto' : 'Cerrado'} · {e.detalle.toLowerCase()}
    </span>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <p className="mb-2 text-[13px] font-semibold">{titulo}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activa}
      className={cx('rounded-full px-3.5 py-2 text-[13px] font-semibold ring-1 transition', activa ? 'bg-ink text-white ring-ink' : 'bg-white text-muted ring-line hover:text-ink hover:ring-ink/30')}>
      {children}
    </button>
  );
}

// ───────── Preguntas frecuentes ─────────
function Preguntas() {
  const [abierta, setAbierta] = useState<number | null>(0);
  return (
    <Seccion id="preguntas" etiqueta="Preguntas frecuentes" titulo="Lo que más nos preguntan">
      <div className="mx-auto max-w-3xl divide-y divide-line rounded-[28px] bg-white px-5 ring-1 ring-line md:px-7">
        {PREGUNTAS.map(([p, r], i) => (
          <div key={p}>
            <button type="button" onClick={() => setAbierta(abierta === i ? null : i)} aria-expanded={abierta === i}
              className="flex w-full items-center gap-4 py-5 text-left text-[15px] font-semibold">
              <span className="flex-1">{p}</span>
              <ChevronDown className={cx('size-5 shrink-0 text-subtle transition-transform duration-300', abierta === i && 'rotate-180 text-brand')} />
            </button>
            <AnimatePresence initial={false}>
              {abierta === i && (
                <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden pb-5 text-sm leading-relaxed text-muted">{r}</motion.p>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </Seccion>
  );
}

// ───────── Pie ─────────
function Pie() {
  const d = useDatos();
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:px-8">
        <div>
          <Logo />
          <p className="mt-3 text-sm italic text-muted">…la sonrisa perfecta a tu alcance</p>
        </div>
        <div className="text-sm text-muted md:ml-auto md:text-right">
          <p>{lugar(d)}</p>
          {telefonos(d) && <p>{telefonos(d)}</p>}
          <p className="mt-2 text-xs">© {new Date().getFullYear()} {d.nombre} · <Link to="/login" className="font-semibold hover:text-brand">Acceso del personal</Link></p>
        </div>
      </div>
    </footer>
  );
}

function Seccion({ id, etiqueta, titulo, children }: { id: string; etiqueta: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-5 md:px-8">
      <motion.div {...alVer} variants={aparecer} className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">{etiqueta}</p>
        <h2 className="mt-2 max-w-2xl text-[28px] font-semibold leading-tight tracking-[-0.03em] md:text-[38px]">{titulo}</h2>
      </motion.div>
      {children}
    </section>
  );
}
