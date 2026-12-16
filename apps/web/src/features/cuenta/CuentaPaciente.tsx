import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BadgePercent, CircleAlert, CircleCheck, MessageCircle, PiggyBank, Stethoscope, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Cargando, CLASE_CAMPO, Insignia, Tarjeta, Vacio } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { cx, soles } from '../../lib/formato';
import type { Cuenta, MovimientoCuenta, Plan } from '../../lib/tipos';
import { Cobrar, type DatosPago } from './Cobrar';
import { useConfirmar } from '../../lib/confirmar';
import { Cuotas } from './Cuotas';

/*
 * Todo el dinero de un paciente vive en la pestaña «Cuenta» de su ficha. Responde, en este orden:
 *   1. ¿Me debe algo hoy?          → el semáforo de arriba
 *   2. ¿Cuánto falta del tratamiento? → la barra de tres colores
 *   3. ¿Qué pasó con su plata?      → el estado de cuenta, como el de un banco
 * En las demás pestañas solo se muestra <MiniCuenta>, que lleva aquí.
 */

/** Palabras únicas para el estado de la cuenta, iguales en todo el sistema. */
export function estadoCuenta(c: Pick<Cuenta, 'saldo'>) {
  if (c.saldo > 0) return { texto: 'Debe por lo ya hecho', corto: `Debe ${soles(c.saldo)}`, tono: 'danger' as const };
  if (c.saldo < 0) return { texto: 'A favor del paciente', corto: `A favor ${soles(-c.saldo)}`, tono: 'ok' as const };
  return { texto: 'Al día', corto: 'Al día', tono: 'ok' as const };
}

/** Las tres partes del tratamiento: pagado, hecho sin pagar (deuda) y por hacer. */
export function partesTratamiento(c: Cuenta) {
  const total = Math.max(c.totalNeto, c.totalPagado);
  const pagado = Math.min(c.totalPagado, total);
  const deuda = Math.max(0, c.saldo);
  const porHacer = Math.max(0, total - pagado - deuda);
  return { total, pagado, deuda, porHacer };
}

const COLOR = { pagado: 'bg-ok', deuda: 'bg-danger', porHacer: 'bg-line' };

/** Barra de tres colores del tratamiento, con leyenda opcional. */
export function BarraTratamiento({ cuenta, alto = 'h-3.5', leyenda = true }: { cuenta: Cuenta; alto?: string; leyenda?: boolean }) {
  const { total, pagado, deuda, porHacer } = partesTratamiento(cuenta);
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  const partes = [
    { clave: 'pagado' as const, texto: 'Pagado', monto: pagado },
    { clave: 'deuda' as const, texto: 'Debe (ya hecho)', monto: deuda },
    { clave: 'porHacer' as const, texto: 'Por hacer', monto: porHacer },
  ];
  return (
    <div>
      <div className={cx('flex overflow-hidden rounded-full bg-line', alto)} role="img"
        aria-label={partes.map((p) => `${p.texto} ${soles(p.monto)}`).join(', ')}>
        {partes.map((p, i) => p.monto > 0 && (
          <motion.div key={p.clave} className={cx('h-full', COLOR[p.clave], i > 0 && 'border-l-2 border-white')}
            initial={{ width: 0 }} animate={{ width: `${pct(p.monto)}%` }} transition={{ duration: 0.7, delay: i * 0.12, ease: 'easeOut' }} />
        ))}
      </div>
      {leyenda && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {partes.map((p) => (
            <div key={p.clave} className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                <span className={cx('size-2.5 shrink-0 rounded-full', COLOR[p.clave], p.clave === 'porHacer' && 'ring-1 ring-subtle')} />
                <span className="truncate">{p.texto}</span>
              </p>
              <p className={cx('mt-0.5 text-sm font-extrabold', p.clave === 'pagado' ? 'text-ok' : p.clave === 'deuda' && p.monto > 0 ? 'text-danger' : 'text-ink')}>{soles(p.monto)}</p>
              <p className="text-[11px] text-muted">{Math.round(pct(p.monto))}%</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Franja compacta con la cuenta, para el plan y las atenciones: lleva a la pestaña Cuenta. */
export function MiniCuenta({ cuenta, alVer }: { cuenta: Cuenta; alVer: () => void }) {
  const estado = estadoCuenta(cuenta);
  return (
    <button onClick={alVer} className="group flex w-full flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl bg-white px-5 py-4 text-left ring-1 ring-line transition hover:ring-brand">
      <span className="grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand"><Wallet className="size-5" /></span>
      <span className="min-w-[200px] flex-1">
        <span className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
          <span className="font-semibold">Tratamiento {soles(partesTratamiento(cuenta).total)}</span>
          <span className="text-muted">Falta {soles(cuenta.pendientePlan)}</span>
        </span>
        <BarraTratamiento cuenta={cuenta} alto="h-2.5" leyenda={false} />
      </span>
      <Insignia tono={estado.tono === 'danger' ? 'warn' : 'ok'}>{estado.corto}</Insignia>
      <span className="flex items-center gap-1 text-[13px] font-semibold text-brand">Ver cuenta <ArrowRight className="size-4 transition group-hover:translate-x-0.5" /></span>
    </button>
  );
}

const diasDesde = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
const enlaceWhatsApp = (telefono: string, texto: string) => {
  const d = telefono.replace(/\D/g, '');
  return d.length >= 9 ? `https://wa.me/${d.length === 9 ? `51${d}` : d}?text=${encodeURIComponent(texto)}` : null;
};

/** La pestaña Cuenta del paciente. */
export function CuentaPaciente({ pacienteId, nombre, telefono }: { pacienteId: number; nombre: string; telefono: string | null }) {
  const cliente = useQueryClient();
  const plan = useQuery(consultas.plan(pacienteId));
  const estado = useQuery(consultas.estadoCuenta(pacienteId));
  const guardar = (p: Plan) => {
    cliente.setQueryData(consultas.plan(pacienteId).queryKey, p);
    cliente.invalidateQueries({ queryKey: consultas.estadoCuenta(pacienteId).queryKey });
    cliente.invalidateQueries({ queryKey: ['atenciones', pacienteId] });
    cliente.invalidateQueries({ queryKey: ['atencion'] });
    cliente.invalidateQueries({ queryKey: ['caja'] });
  };
  if (plan.error || estado.error) return <Aviso>{((plan.error ?? estado.error) as ApiError).message}</Aviso>;
  if (!plan.data || !estado.data) return <Tarjeta><Cargando /></Tarjeta>;
  const cuenta = plan.data.cuenta;

  return (
    <div className="space-y-6">
      <Semaforo pacienteId={pacienteId} plan={plan.data} debeDesde={estado.data.debeDesde} cargosSinPagar={estado.data.cargosSinPagar}
        nombre={nombre} telefono={telefono} alGuardar={guardar} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <EstadoDeCuenta movimientos={estado.data.movimientos} />
        <div className="space-y-5 xl:sticky xl:top-[100px]">
          <TarjetaTratamiento pacienteId={pacienteId} plan={plan.data} alGuardar={guardar} />
          {cuenta.totalPlan > 0 && <Cuotas pacienteId={pacienteId} cuenta={cuenta} alGuardar={guardar} />}
        </div>
      </div>
    </div>
  );
}

// ───────── 1. ¿Me debe algo hoy? ─────────
function Semaforo({ pacienteId, plan, debeDesde, cargosSinPagar, nombre, telefono, alGuardar }: {
  pacienteId: number; plan: Plan; debeDesde: string | null; cargosSinPagar: number; nombre: string; telefono: string | null; alGuardar: (p: Plan) => void;
}) {
  const { cuenta } = plan;
  const [cobrando, setCobrando] = useState(false);
  const pagar = useMutation({
    mutationFn: (d: DatosPago) => api<Plan>(`/pacientes/${pacienteId}/pagos`, { body: d }),
    onSuccess: (p) => { alGuardar(p); setCobrando(false); },
  });
  const debe = cuenta.saldo > 0, aFavor = cuenta.saldo < 0;
  const dias = debeDesde ? diasDesde(debeDesde) : 0;
  const tono = debe ? (dias > 30 ? 'danger' : 'warn') : 'ok';
  const Icono = debe ? CircleAlert : aFavor ? PiggyBank : CircleCheck;
  const primerNombre = nombre.split(' ')[0];
  const wa = debe && telefono ? enlaceWhatsApp(telefono,
    `Hola ${primerNombre}, te saludamos del consultorio. Te recordamos que tienes un saldo pendiente de ${soles(cuenta.saldo)} por tu tratamiento. Puedes pagar en tu próxima visita o por Yape/Plin. ¡Gracias!`) : null;

  return (
    <motion.section layout className={cx('overflow-hidden rounded-3xl ring-1',
      tono === 'danger' ? 'bg-danger-soft/60 ring-danger/20' : tono === 'warn' ? 'bg-warn-soft/60 ring-warn/20' : 'bg-ok-soft/60 ring-ok/20')}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4 px-5 py-5 md:px-6">
        <motion.span initial={{ scale: 0.6, rotate: -15 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 15 }}
          className={cx('grid size-14 shrink-0 place-items-center rounded-2xl text-white shadow-lg',
            tono === 'danger' ? 'bg-danger shadow-danger/30' : tono === 'warn' ? 'bg-warn shadow-warn/30' : 'bg-ok shadow-ok/30')}>
          <Icono className="size-7" />
        </motion.span>
        <div className="min-w-[200px] flex-1">
          <p className="text-[13px] font-semibold text-muted">{debe ? `${primerNombre} debe hoy` : aFavor ? `${primerNombre} tiene a favor` : `${primerNombre} está al día`}</p>
          <p className={cx('text-[32px] font-extrabold leading-tight tracking-tight',
            tono === 'danger' ? 'text-danger' : tono === 'warn' ? 'text-warn' : 'text-ok')}>
            {debe ? soles(cuenta.saldo) : aFavor ? soles(-cuenta.saldo) : 'S/ 0.00'}
          </p>
          <p className="text-[13px] text-muted">
            {debe
              ? `Por ${cargosSinPagar} procedimiento${cargosSinPagar === 1 ? '' : 's'} ya hecho${cargosSinPagar === 1 ? '' : 's'}${debeDesde ? ` · ${dias === 0 ? 'desde hoy' : `desde hace ${dias} día${dias === 1 ? '' : 's'}`}` : ''}`
              : aFavor ? 'Pagó por adelantado: se descuenta de lo que se haga después.'
              : cuenta.pendientePlan > 0 ? `Todo lo hecho está pagado. Del tratamiento faltan ${soles(cuenta.pendientePlan)}.` : 'No tiene nada pendiente.'}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Boton onClick={() => setCobrando(!cobrando)} className="flex-1 sm:flex-none"><Wallet className="size-4" /> Cobrar</Boton>
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-ink ring-1 ring-line transition hover:ring-ok sm:flex-none">
              <MessageCircle className="size-4 text-ok" /> Recordar pago
            </a>
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {cobrando && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="border-t border-black/5 bg-white px-5 py-5 md:px-6">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-bold">Registrar un pago</p>
                <button onClick={() => setCobrando(false)} aria-label="Cerrar" className="text-muted hover:text-ink"><X className="size-4" /></button>
              </div>
              <div className="max-w-xl"><Cobrar cuenta={cuenta} onPagar={(d) => pagar.mutate(d)} cargando={pagar.isPending} error={pagar.error} /></div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

// ───────── 2. ¿Cuánto falta del tratamiento? ─────────
function TarjetaTratamiento({ pacienteId, plan, alGuardar }: { pacienteId: number; plan: Plan; alGuardar: (p: Plan) => void }) {
  const { usuario } = useAuth();
  const { cuenta, descuentos } = plan;
  const [descontando, setDescontando] = useState(false);
  const puedeDescontar = usuario!.rol !== 'recepcion';
  const quitarDesc = useMutation({ mutationFn: (id: number) => api<Plan>(`/pacientes/${pacienteId}/descuentos/${id}`, { method: 'DELETE' }), onSuccess: alGuardar });
  const delPlan = descuentos.filter((d) => d.alcance === 'plan');
  const confirmar = useConfirmar();
  const quitarDescuento = async (d: (typeof delPlan)[number]) => {
    const ok = await confirmar({
      tono: 'peligro', titulo: '¿Quitar este descuento?', monto: soles(d.monto), textoBoton: 'Sí, quitar descuento',
      mensaje: 'El paciente volverá a deber ese monto.', detalle: d.motivo ? [['Motivo', d.motivo]] : undefined,
    });
    if (ok) quitarDesc.mutate(d.id);
  };

  if (cuenta.totalPlan === 0) {
    return <Tarjeta titulo="Tratamiento"><Vacio>Aún no tiene un plan de tratamiento con precios.</Vacio></Tarjeta>;
  }
  return (
    <Tarjeta titulo="Tratamiento completo" accion={<span className="text-sm font-extrabold">{soles(partesTratamiento(cuenta).total)}</span>}>
      <BarraTratamiento cuenta={cuenta} />
      <div className="mt-4 flex items-center justify-between rounded-2xl bg-canvas px-4 py-3">
        <span className="text-[13px] font-semibold">Falta pagar del tratamiento</span>
        <span className={cx('text-lg font-extrabold', cuenta.pendientePlan > 0 ? 'text-ink' : 'text-ok')}>{soles(cuenta.pendientePlan)}</span>
      </div>

      {(delPlan.length > 0 || cuenta.descuentoCobros > 0) && (
        <ul className="mt-3 space-y-1 text-[13px]">
          <li className="flex justify-between text-muted"><span>Precio sin descuentos</span><span>{soles(cuenta.totalPlan)}</span></li>
          {delPlan.map((d) => (
            <li key={d.id} className="group flex items-center justify-between gap-2 text-ok">
              <span className="flex items-center gap-1.5"><BadgePercent className="size-3.5" />
                Descuento{d.porcentaje ? ` ${d.porcentaje}%` : ''}{d.motivo && <span className="text-xs text-muted">· {d.motivo}</span>}
                {puedeDescontar && (
                  <button onClick={() => quitarDescuento(d)} aria-label="Quitar descuento" className="text-subtle opacity-0 transition hover:text-danger group-hover:opacity-100"><X className="size-3.5" /></button>
                )}
              </span>
              <span className="font-semibold">− {soles(d.monto)}</span>
            </li>
          ))}
          {cuenta.descuentoCobros > 0 && <li className="flex justify-between text-ok"><span>Descuentos al cobrar</span><span className="font-semibold">− {soles(cuenta.descuentoCobros)}</span></li>}
        </ul>
      )}

      {puedeDescontar && (
        <div className="mt-4 border-t border-line pt-3">
          <button onClick={() => setDescontando(!descontando)} className="flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
            <BadgePercent className="size-4" /> {descontando ? 'Cerrar' : 'Dar un descuento al tratamiento'}
          </button>
          <AnimatePresence initial={false}>
            {descontando && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <DescuentoPlan pacienteId={pacienteId} totalPlan={cuenta.totalPlan} alGuardar={(p) => { alGuardar(p); setDescontando(false); }} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </Tarjeta>
  );
}

function DescuentoPlan({ pacienteId, totalPlan, alGuardar }: { pacienteId: number; totalPlan: number; alGuardar: (p: Plan) => void }) {
  const [tipo, setTipo] = useState<'%' | 'S/'>('%');
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const v = Number(valor) || 0;
  const monto = tipo === '%' ? Math.round(totalPlan * v) / 100 : v;
  const guardar = useMutation({
    mutationFn: () => api<Plan>(`/pacientes/${pacienteId}/descuentos`, { body: tipo === '%' ? { porcentaje: v, motivo } : { monto: v, motivo } }),
    onSuccess: alGuardar,
  });
  const confirmar = useConfirmar();
  const aplicar = async () => {
    const ok = await confirmar({
      tono: 'aviso', titulo: '¿Aplicar este descuento?', monto: `− ${soles(monto)}`, textoBoton: 'Sí, aplicar',
      detalle: [['Sobre', soles(totalPlan)], ...(tipo === '%' ? [['Porcentaje', `${v}%`] as [string, string]] : []), ...(motivo.trim() ? [['Motivo', motivo.trim()] as [string, string]] : [])],
      mensaje: 'Se descuenta del total del tratamiento.',
    });
    if (ok) guardar.mutate();
  };
  return (
    <div className="space-y-2.5 pt-3">
      <div className="flex gap-2">
        <div className="flex rounded-xl bg-canvas p-0.5">
          {(['%', 'S/'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)} className={cx('rounded-[8px] px-3 text-sm font-bold', tipo === t ? 'bg-brand text-white' : 'text-muted')}>{t}</button>
          ))}
        </div>
        <input value={valor} onChange={(e) => setValor(e.target.value)} type="number" min="0" step="0.01" placeholder={tipo === '%' ? '10' : '200.00'} aria-label="Valor del descuento" className={cx(CLASE_CAMPO, 'w-24 py-2')} />
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" aria-label="Motivo del descuento" className={cx(CLASE_CAMPO, 'min-w-0 flex-1 py-2')} />
      </div>
      {v > 0 && <p className="text-xs text-muted">Descuento de <b className="text-ok">{soles(monto)}</b> sobre {soles(totalPlan)}.</p>}
      {guardar.error && <Aviso>{(guardar.error as ApiError).message}</Aviso>}
      <Boton chico className="w-full" disabled={v <= 0} cargando={guardar.isPending} onClick={aplicar}>Aplicar descuento</Boton>
    </div>
  );
}

// ───────── 3. ¿Qué pasó con su plata? ─────────
type Filtro = 'todo' | 'cargo' | 'pago';
const COMO_PAGO: Record<string, string> = { efectivo: 'en efectivo', yape: 'con Yape', plin: 'con Plin', tarjeta: 'con tarjeta', transferencia: 'por transferencia' };

/** Cómo quedó la cuenta, en palabras. Los días pasados van en gris: solo el último muestra cómo está hoy. */
function Quedo({ saldo, pasado }: { saldo: number; pasado?: boolean }) {
  const texto = saldo > 0.004 ? `${pasado ? 'Debía' : 'Debe'} ${soles(saldo)}` : saldo < -0.004 ? `A favor ${soles(-saldo)}` : 'Al día';
  const clase = pasado ? 'bg-canvas text-muted' : saldo > 0.004 ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok';
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', clase)}>
      {Math.abs(saldo) <= 0.004 && <CircleCheck className="size-3.5" />}{texto}
    </span>
  );
}

const diaLimaDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
const fDiaLargo = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Historial de la cuenta por día: lo que se le hizo ese día (y cuánto costó), lo que pagó,
 * y cómo quedó al terminar el día. Así no aparece una «deuda» de un momento que se pagó minutos después.
 */
function EstadoDeCuenta({ movimientos }: { movimientos: MovimientoCuenta[] }) {
  const [filtro, setFiltro] = useState<Filtro>('todo');
  const costo = movimientos.filter((m) => m.tipo === 'cargo').reduce((s, m) => s + m.monto, 0);
  const pago = -movimientos.filter((m) => m.tipo !== 'cargo').reduce((s, m) => s + m.monto, 0);

  // Días, del más reciente al más antiguo; dentro del día, en el orden en que pasó
  const dias = new Map<string, MovimientoCuenta[]>();
  for (const m of movimientos) { const d = diaLimaDe(m.fecha); dias.set(d, [...(dias.get(d) ?? []), m]); }
  const grupos = [...dias].map(([dia, lista]) => ({
    dia, saldoFinal: lista[0].saldo, // la lista viene del más reciente: el primero es el último del día
    items: [...lista].reverse().filter((m) => filtro === 'todo' || (filtro === 'cargo' ? m.tipo === 'cargo' : m.tipo !== 'cargo')),
  })).filter((g) => g.items.length);

  return (
    <Tarjeta titulo="Historial de la cuenta" accion={
      <div className="flex rounded-full bg-canvas p-0.5 text-xs font-semibold">
        {([['todo', 'Todo'], ['cargo', 'Lo que se hizo'], ['pago', 'Pagos']] as const).map(([id, t]) => (
          <button key={id} onClick={() => setFiltro(id)} aria-pressed={filtro === id}
            className={cx('rounded-full px-3 py-1 transition', filtro === id ? 'bg-white text-ink shadow-sm' : 'text-muted')}>{t}</button>
        ))}
      </div>
    }>
      <div className="mb-4 grid grid-cols-2 gap-3 text-[13px]">
        <div className="rounded-2xl bg-canvas px-4 py-3"><p className="text-muted">Lo que se le hizo costó</p><p className="text-base font-extrabold">{soles(costo)}</p></div>
        <div className="rounded-2xl bg-ok-soft/60 px-4 py-3"><p className="text-muted">Lo que pagó</p><p className="text-base font-extrabold text-ok">{soles(pago)}</p></div>
      </div>
      {!grupos.length ? <Vacio>{movimientos.length ? 'Nada con este filtro.' : 'Aún no se le ha hecho nada ni ha pagado.'}</Vacio> : (
        <div className="space-y-3">
          {grupos.map((g, k) => {
            const t = fDiaLargo.format(new Date(`${g.dia}T12:00:00-05:00`));
            return (
              <motion.section key={g.dia} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(k, 8) * 0.04 }}
                className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/60 px-4 py-2.5">
                  <h3 className="text-[13px] font-bold">{t.charAt(0).toUpperCase() + t.slice(1)}</h3>
                  {filtro === 'todo' && <span className="flex items-center gap-2 text-xs text-muted">{k === 0 ? 'Así está hoy' : 'Así quedó ese día'} <Quedo saldo={g.saldoFinal} pasado={k > 0} /></span>}
                </header>
                <ul className="divide-y divide-line">
                  {g.items.map((m) => {
                    const hecho = m.tipo === 'cargo';
                    const Icono = hecho ? Stethoscope : m.tipo === 'pago' ? Wallet : BadgePercent;
                    const titulo = hecho ? m.detalle : m.tipo === 'pago' ? `Pagó ${COMO_PAGO[m.metodo ?? 'efectivo']}` : m.detalle;
                    const sub = hecho ? 'Se le hizo' : m.tipo === 'pago' ? m.detalle : 'Descuento al cobrar';
                    return (
                      <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                        <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', hecho ? 'bg-brand-soft text-brand' : 'bg-ok-soft text-ok')}><Icono className="size-4" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[13px] font-semibold leading-snug">
                            {hecho && m.atencionId ? <Link to={`/atenciones/${m.atencionId}`} className="hover:text-brand hover:underline">{titulo}</Link> : titulo}
                          </p>
                          <p className="line-clamp-2 text-xs text-muted">{sub}{m.nota && !hecho ? ` · ${m.nota}` : ''}</p>
                        </div>
                        <p className="shrink-0 text-right">
                          <span className="block text-[11px] font-semibold text-muted">{hecho ? 'Costó' : m.tipo === 'pago' ? 'Pagó' : 'Descuento'}</span>
                          <span className={cx('text-sm font-bold', hecho ? 'text-ink' : 'text-ok')}>{soles(Math.abs(m.monto))}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </motion.section>
            );
          })}
        </div>
      )}
    </Tarjeta>
  );
}
