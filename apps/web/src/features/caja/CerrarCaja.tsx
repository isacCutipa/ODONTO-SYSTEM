import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Coins, Lock, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Aviso, Boton, Cargando, Portal } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import { cx, fechaLarga, mediodia, soles } from '../../lib/formato';
import type { CierreCaja } from '../../lib/tipos';

const BILLETES = [200, 100, 50, 20, 10];
const MONEDAS = [5, 2, 1, 0.5, 0.2, 0.1];
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cierre de caja: cuántos soles en efectivo hay en la caja contra los que dice el sistema.
 * Se puede escribir el total o contarlo billete por billete.
 */
export function CerrarCaja({ fecha, cerrar }: { fecha: string; cerrar: () => void }) {
  const cliente = useQueryClient();
  const dia = useQuery(consultas.cajaDia(fecha));
  const [total, setTotal] = useState('');
  const [porBillete, setPorBillete] = useState(false);
  const [cuenta, setCuenta] = useState<Record<string, string>>({});
  const [nota, setNota] = useState('');
  const contadoBilletes = r2([...BILLETES, ...MONEDAS].reduce((s, d) => s + d * (Number(cuenta[d]) || 0), 0));
  const contado = porBillete ? contadoBilletes : Number(total.replace(',', '.'));
  const listo = porBillete ? Object.values(cuenta).some((v) => v !== '') : total.trim() !== '' && !Number.isNaN(contado);
  const esperado = dia.data?.resumen.efectivo ?? 0;
  const diferencia = r2(contado - esperado);
  const cuadra = Math.abs(diferencia) < 0.1;

  const guardar = useMutation({
    mutationFn: () => api<CierreCaja>('/caja/cierre', { body: { fecha, contado, nota: nota.trim() || null } }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['caja'] });
      cliente.invalidateQueries({ queryKey: ['resumen'] });
    },
  });
  const error = guardar.error as ApiError | null;
  const hecho = guardar.data ?? null;

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onMouseDown={cerrar}>
        <motion.div role="dialog" aria-modal="true" aria-labelledby="cierre-titulo" onMouseDown={(e) => e.stopPropagation()}
          initial={{ y: 14, scale: 0.97 }} animate={{ y: 0, scale: 1 }} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
          <header className="flex items-center gap-3 border-b border-line px-6 py-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-ink text-white"><Lock className="size-5" /></span>
            <div className="flex-1">
              <h2 id="cierre-titulo" className="text-lg font-bold">Cerrar caja</h2>
              <p className="text-xs text-muted">{fechaLarga(mediodia(fecha))}</p>
            </div>
            <button onClick={cerrar} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-canvas"><X className="size-5" /></button>
          </header>

          {!dia.data ? <Cargando /> : hecho ? (
            <div className="px-6 py-8 text-center">
              <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} className={cx('mx-auto mb-3 grid size-14 place-items-center rounded-2xl', hecho.diferencia === 0 ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
                <CheckCircle2 className="size-7" />
              </motion.span>
              <p className="text-lg font-bold">Caja cerrada</p>
              <p className="text-sm text-muted">{hecho.diferencia === 0 ? 'Cuadró exacto.' : hecho.diferencia > 0 ? `Sobraron ${soles(hecho.diferencia)}.` : `Faltaron ${soles(-hecho.diferencia)}.`} Quedó registrado a nombre de {hecho.por}.</p>
              <Boton className="mt-5 w-full" onClick={cerrar}>Listo</Boton>
            </div>
          ) : (
            <div className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-2xl bg-canvas p-3">
                  <p className="text-xs text-muted">Efectivo según el sistema</p>
                  <p className="text-xl font-extrabold">{soles(esperado)}</p>
                </div>
                <div className="rounded-2xl bg-canvas p-3">
                  <p className="text-xs text-muted">Yape, Plin, tarjeta…</p>
                  <p className="text-xl font-extrabold text-muted">{soles(dia.data.resumen.digital)}</p>
                  <p className="text-[10px] text-subtle">no se cuenta: ya está en la cuenta</p>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[13px] font-semibold">¿Cuánto efectivo hay en la caja?</p>
                  <button type="button" onClick={() => setPorBillete((v) => !v)} className="flex items-center gap-1 text-xs font-semibold text-brand">
                    <Coins className="size-3.5" /> {porBillete ? 'Escribir el total' : 'Contar por billetes'}
                  </button>
                </div>
                {porBillete ? (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-canvas p-3 sm:grid-cols-3">
                    {[...BILLETES, ...MONEDAS].map((d) => (
                      <label key={d} className="flex items-center gap-2 text-xs">
                        <span className={cx('w-14 shrink-0 rounded-md px-1.5 py-1 text-center font-bold', d >= 10 ? 'bg-ok-soft text-ok' : 'bg-white text-muted')}>S/ {d < 1 ? d.toFixed(2) : d}</span>
                        <span className="text-muted">×</span>
                        <input type="number" min={0} inputMode="numeric" value={cuenta[d] ?? ''} onChange={(e) => setCuenta((c) => ({ ...c, [d]: e.target.value }))} aria-label={`Cantidad de S/ ${d}`}
                          className="h-8 w-full min-w-0 rounded-lg border border-line bg-white px-2 text-sm outline-none focus:border-brand" />
                      </label>
                    ))}
                    <p className="col-span-full mt-1 text-right text-sm">Total: <b>{soles(contadoBilletes)}</b></p>
                  </div>
                ) : (
                  <input type="text" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0.00" autoFocus
                    aria-label="Efectivo contado" className="h-14 w-full rounded-2xl border border-line px-4 text-center text-2xl font-extrabold outline-none focus:border-brand focus:ring-4 focus:ring-brand/10" />
                )}
                <p className="mt-1.5 text-[11px] text-muted">Sin contar el sencillo con el que abriste la caja.</p>
              </div>

              {listo && (
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                  className={cx('rounded-2xl px-4 py-3 text-center font-bold', cuadra ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
                  {cuadra ? '✓ Cuadra' : diferencia > 0 ? `Sobran ${soles(diferencia)}` : `Faltan ${soles(-diferencia)}`}
                </motion.div>
              )}
              {listo && !cuadra && (
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-semibold">¿Qué pasó?</span>
                  <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={300} placeholder="Ej.: se pagó el delivery del material en efectivo y no se registró"
                    className="w-full resize-none rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-brand" />
                </label>
              )}
              {dia.data.cierre && <Aviso tono="info">Este día ya lo cerró {dia.data.cierre.por}. Si lo guardas de nuevo, se corrige (solo administración).</Aviso>}
              {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
              <Boton className="w-full" disabled={!listo || (!cuadra && !nota.trim())} cargando={guardar.isPending} onClick={() => guardar.mutate()}>
                <Lock className="size-4" /> Cerrar la caja
              </Boton>
            </div>
          )}
        </motion.div>
      </motion.div>
    </Portal>
  );
}
