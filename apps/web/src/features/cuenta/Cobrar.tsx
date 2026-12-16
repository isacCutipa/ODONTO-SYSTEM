import { AnimatePresence, motion } from 'motion/react';
import { BadgePercent, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Aviso, Boton, CLASE_CAMPO } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { NOMBRE_METODO } from '../../lib/atenciones';
import { cx, soles } from '../../lib/formato';
import type { Cuenta, MetodoPago } from '../../lib/tipos';
import { useConfirmar } from '../../lib/confirmar';

const METODOS = Object.entries(NOMBRE_METODO) as [MetodoPago, string][];
const redondear = (n: number) => Math.round(n * 100) / 100;

export interface DatosPago {
  monto: number; metodo: MetodoPago; concepto: string | null;
  descuento: { monto: number; porcentaje: number | null; motivo: string | null } | null;
}

/**
 * Formulario de cobro flexible: atajos (lo de hoy, la próxima cuota, toda la deuda,
 * todo el tratamiento) o cualquier monto, con descuento opcional en soles o en %.
 */
export function Cobrar({ cuenta, pendienteHoy = 0, onPagar, cargando, error, puedeDescontar = true }: {
  cuenta: Cuenta; pendienteHoy?: number; onPagar: (d: DatosPago) => void; cargando: boolean; error: Error | null; puedeDescontar?: boolean;
}) {
  const atajos = [
    pendienteHoy > 0 && { id: 'hoy', texto: 'Lo de hoy', monto: pendienteHoy },
    cuenta.proximaCuota && { id: 'cuota', texto: `Cuota ${cuenta.proximaCuota.numero}${cuenta.proximaCuota.vencida ? ' (vencida)' : ''}`, monto: cuenta.proximaCuota.falta },
    cuenta.saldo > 0 && { id: 'deuda', texto: 'Toda la deuda', monto: cuenta.saldo },
    cuenta.pendientePlan > 0 && { id: 'todo', texto: 'Todo el tratamiento', monto: cuenta.pendientePlan },
  ].filter(Boolean) as { id: string; texto: string; monto: number }[];

  const [atajo, setAtajo] = useState<string>(atajos[0]?.id ?? 'otro');
  const [tocado, setTocado] = useState(false); // si quien cobra ya eligió, no se le cambia la opción
  const [base, setBase] = useState(atajos[0] ? atajos[0].monto.toFixed(2) : '');
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo');
  const [conDescuento, setConDescuento] = useState(false);
  const [tipoDesc, setTipoDesc] = useState<'%' | 'S/'>('%');
  const [valorDesc, setValorDesc] = useState('');
  const [motivo, setMotivo] = useState('');

  // Si cambian los montos (otro pago, otro procedimiento), el atajo elegido se actualiza
  const montoAtajo = atajos.find((x) => x.id === atajo)?.monto;
  useEffect(() => { if (montoAtajo !== undefined) setBase(montoAtajo.toFixed(2)); }, [montoAtajo]);
  // Al marcar algo como hecho hoy, "Lo de hoy" pasa a ser la opción sugerida
  useEffect(() => {
    if (!tocado && pendienteHoy > 0) { setAtajo('hoy'); setBase(pendienteHoy.toFixed(2)); }
  }, [pendienteHoy, tocado]);

  const b = Number(base) || 0;
  const v = Number(valorDesc) || 0;
  const descuento = conDescuento ? redondear(Math.min(b, tipoDesc === '%' ? (b * v) / 100 : v)) : 0;
  const cobrar = redondear(b - descuento);
  const abono = redondear(cobrar + descuento - Math.max(0, cuenta.saldo));

  const confirmar = useConfirmar();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const concepto = atajos.find((x) => x.id === atajo)?.texto;
    const ok = await confirmar({
      tono: 'pago', titulo: '¿Registrar este pago?', monto: soles(cobrar), textoBoton: 'Sí, registrar pago',
      detalle: [
        ['Método', NOMBRE_METODO[metodo]],
        ...(concepto ? [['Por', concepto] as [string, string]] : []),
        ...(descuento > 0 ? [['Descuento', `${soles(descuento)}${motivo.trim() ? ` · ${motivo.trim()}` : ''}`] as [string, string]] : []),
      ],
      mensaje: 'Quedará en la caja de hoy y en la cuenta del paciente.',
    });
    if (!ok) return;
    onPagar({
      monto: cobrar, metodo,
      concepto: atajos.find((x) => x.id === atajo)?.texto ?? null,
      descuento: descuento > 0 ? { monto: descuento, porcentaje: tipoDesc === '%' ? v : null, motivo: motivo.trim() || null } : null,
    });
  };
  const err = error as ApiError | null;

  return (
    <form onSubmit={enviar} className="space-y-3">
      <div>
        <span className="mb-1.5 block text-[13px] font-semibold">¿Qué paga?</span>
        <div className="flex flex-wrap gap-1.5">
          {atajos.map((x) => (
            <button key={x.id} type="button" onClick={() => { setTocado(true); setAtajo(x.id); setBase(x.monto.toFixed(2)); }}
              className={cx('rounded-xl px-3 py-1.5 text-left text-xs ring-1 ring-inset transition',
                atajo === x.id ? 'bg-brand-soft font-bold text-brand ring-brand' : 'bg-white font-medium text-muted ring-line hover:text-ink')}>
              {x.texto}<span className="block text-[13px] font-extrabold">{soles(x.monto)}</span>
            </button>
          ))}
          <button type="button" onClick={() => { setTocado(true); setAtajo('otro'); setBase(''); }}
            className={cx('rounded-xl px-3 py-1.5 text-xs ring-1 ring-inset transition',
              atajo === 'otro' ? 'bg-brand-soft font-bold text-brand ring-brand' : 'bg-white font-medium text-muted ring-line hover:text-ink')}>
            Otro monto<span className="block text-[13px] font-extrabold">S/ …</span>
          </button>
        </div>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-[13px] font-semibold">Monto (S/)</span>
        <input value={base} onChange={(e) => { setTocado(true); setBase(e.target.value); setAtajo('otro'); }} type="number" min="0" step="0.01" required
          className={cx(CLASE_CAMPO, 'text-base font-bold')} />
      </label>

      {/* Descuento a este cobro */}
      {puedeDescontar && (!conDescuento ? (
        <button type="button" onClick={() => setConDescuento(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline">
          <BadgePercent className="size-3.5" /> Aplicar descuento a este cobro
        </button>
      ) : (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-2 overflow-hidden rounded-xl bg-canvas p-3">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-[13px] font-semibold">Descuento</span>
            <button type="button" onClick={() => { setConDescuento(false); setValorDesc(''); }} aria-label="Quitar descuento" className="text-subtle hover:text-danger"><X className="size-4" /></button>
          </div>
          <div className="flex gap-2">
            <div className="flex rounded-xl bg-white p-0.5 ring-1 ring-line">
              {(['%', 'S/'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setTipoDesc(t)}
                  className={cx('rounded-[8px] px-3 text-sm font-bold', tipoDesc === t ? 'bg-brand text-white' : 'text-muted')}>{t}</button>
              ))}
            </div>
            <input value={valorDesc} onChange={(e) => setValorDesc(e.target.value)} type="number" min="0" step="0.01" placeholder={tipoDesc === '%' ? '10' : '50.00'}
              className={cx(CLASE_CAMPO, 'w-24 py-2')} />
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional)" className={cx(CLASE_CAMPO, 'flex-1 py-2')} />
          </div>
          <div className="flex gap-1.5">
            {[5, 10, 15, 20].map((p) => (
              <button key={p} type="button" onClick={() => { setTipoDesc('%'); setValorDesc(String(p)); }}
                className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-muted ring-1 ring-line hover:text-ink">{p}%</button>
            ))}
          </div>
        </motion.div>
      ))}

      <div className="space-y-1 rounded-xl border border-line px-3.5 py-2.5 text-[13px]">
        {descuento > 0 && <>
          <div className="flex justify-between text-muted"><span>Monto</span><span>{soles(b)}</span></div>
          <div className="flex justify-between text-ok"><span>Descuento{tipoDesc === '%' && v ? ` (${v}%)` : ''}</span><span>− {soles(descuento)}</span></div>
        </>}
        <div className="flex justify-between text-[15px] font-extrabold"><span>A cobrar</span><span>{soles(cobrar)}</span></div>
        <AnimatePresence initial={false}>
          {abono > 0.009 && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="text-xs text-info">
              {soles(abono)} quedan como adelanto del tratamiento.
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {METODOS.map(([id, texto]) => (
          <button key={id} type="button" onClick={() => setMetodo(id)} aria-pressed={metodo === id}
            className={cx('rounded-lg px-3 py-1.5 text-[13px] transition', metodo === id ? 'bg-brand font-bold text-white' : 'border border-line bg-white font-medium')}>
            {texto}
          </button>
        ))}
      </div>
      {err && <Aviso>{err.errores?.map((x) => x.mensaje).join('. ') || err.message}</Aviso>}
      <Boton type="submit" className="w-full" cargando={cargando} disabled={b <= 0}>
        {cobrar > 0 ? `Cobrar ${soles(cobrar)}` : 'Registrar descuento'}
      </Boton>
    </form>
  );
}
