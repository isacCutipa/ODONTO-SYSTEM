import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, Trash2, Wallet } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './formato';

export interface OpcionesConfirmar {
  titulo: string;
  mensaje?: ReactNode;
  /** Cifra destacada en grande (por ejemplo, el monto de un pago). */
  monto?: string;
  /** Filas «etiqueta: valor» con el detalle de lo que se va a hacer. */
  detalle?: [string, ReactNode][];
  textoBoton?: string;
  /** pago: verde · peligro: rojo (borrar, quitar) · aviso: ámbar (cambios que reemplazan algo). */
  tono?: 'pago' | 'peligro' | 'aviso';
}

type Pendiente = OpcionesConfirmar & { resolver: (ok: boolean) => void };
const Contexto = createContext<((o: OpcionesConfirmar) => Promise<boolean>) | null>(null);

/**
 * Confirmación para acciones sensibles (pagos, descuentos, borrar).
 * Uso: `const confirmar = useConfirmar(); if (!(await confirmar({ titulo: '…' }))) return;`
 */
export function useConfirmar() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useConfirmar necesita <ProveedorConfirmar>');
  return c;
}

const ESTILO = {
  pago: { Icono: Wallet, icono: 'bg-ok text-white shadow-ok/30', boton: 'bg-ok hover:bg-ok/90' },
  peligro: { Icono: Trash2, icono: 'bg-danger text-white shadow-danger/30', boton: 'bg-danger hover:bg-danger/90' },
  aviso: { Icono: CircleAlert, icono: 'bg-warn text-white shadow-warn/30', boton: 'bg-ink hover:bg-ink/85' },
};

export function ProveedorConfirmar({ children }: { children: ReactNode }) {
  const [p, setP] = useState<Pendiente | null>(null);
  const confirmar = useCallback((o: OpcionesConfirmar) => new Promise<boolean>((resolver) => setP({ ...o, resolver })), []);
  const cerrar = (ok: boolean) => { p?.resolver(ok); setP(null); };
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!p) return;
    boton.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); cerrar(false); } };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps

  const e = ESTILO[p?.tono ?? 'aviso'];
  return (
    <Contexto.Provider value={confirmar}>
      {children}
      {createPortal(
        <AnimatePresence>
          {p && (
            <motion.div key="fondo" className="fixed inset-0 z-[100] grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px]"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => cerrar(false)}>
              <motion.div role="alertdialog" aria-modal="true" aria-labelledby="confirmar-titulo"
                initial={{ opacity: 0, scale: 0.92, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }} onMouseDown={(ev) => ev.stopPropagation()}
                className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl">
                <div className="px-6 pb-5 pt-6 text-center">
                  <motion.span initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.05 }}
                    className={cx('mx-auto mb-4 grid size-14 place-items-center rounded-2xl shadow-lg', e.icono)}>
                    <e.Icono className="size-7" />
                  </motion.span>
                  <h2 id="confirmar-titulo" className="text-lg font-extrabold tracking-tight">{p.titulo}</h2>
                  {p.monto && <p className={cx('mt-1 text-[34px] font-extrabold tracking-tight', p.tono === 'peligro' ? 'text-danger' : p.tono === 'pago' ? 'text-ok' : 'text-ink')}>{p.monto}</p>}
                  {p.mensaje && <p className="mt-2 text-[13px] leading-relaxed text-muted">{p.mensaje}</p>}
                </div>
                {p.detalle && p.detalle.length > 0 && (
                  <dl className="mx-6 mb-5 space-y-1.5 rounded-2xl bg-canvas px-4 py-3 text-[13px]">
                    {p.detalle.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
                    ))}
                  </dl>
                )}
                <div className="flex gap-2 border-t border-line bg-canvas/50 px-6 py-4">
                  <button type="button" onClick={() => cerrar(false)}
                    className="flex-1 rounded-full bg-white px-4 py-2.5 text-sm font-semibold ring-1 ring-line transition hover:ring-ink/30">Cancelar</button>
                  <button ref={boton} type="button" onClick={() => cerrar(true)}
                    className={cx('flex-1 rounded-full px-4 py-2.5 text-sm font-bold text-white transition', e.boton)}>{p.textoBoton ?? 'Confirmar'}</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </Contexto.Provider>
  );
}
