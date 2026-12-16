import { Eraser, PenLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '../../lib/formato';

/**
 * Recuadro para firmar con el dedo o el lápiz (tablet, celular) o con el mouse.
 * Devuelve la firma como PNG en base64, o null si se borra.
 */
export function PadFirma({ onChange, etiqueta = 'Firma del paciente', className }: {
  onChange: (png: string | null) => void; etiqueta?: string; className?: string;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const ultimo = useRef<[number, number] | null>(null);
  const [vacio, setVacio] = useState(true);

  // Ajusta la resolución al tamaño real (nítido en pantallas retina)
  useEffect(() => {
    const c = lienzo.current!;
    const ajustar = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (c.width === Math.round(r.width * dpr)) return;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const x = c.getContext('2d')!;
      x.scale(dpr, dpr); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#14171f'; x.lineWidth = 2.4;
      setVacio(true); onChange(null);
    };
    ajustar();
    const obs = new ResizeObserver(ajustar);
    obs.observe(c);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const punto = (e: React.PointerEvent): [number, number] => {
    const r = lienzo.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const bajar = (e: React.PointerEvent) => {
    e.preventDefault();
    lienzo.current!.setPointerCapture(e.pointerId);
    dibujando.current = true; ultimo.current = punto(e);
    const x = lienzo.current!.getContext('2d')!;
    x.beginPath(); x.arc(...ultimo.current, 1.1, 0, Math.PI * 2); x.fillStyle = '#14171f'; x.fill();
  };
  const mover = (e: React.PointerEvent) => {
    if (!dibujando.current || !ultimo.current) return;
    const x = lienzo.current!.getContext('2d')!;
    const p = punto(e);
    // La presión del lápiz engrosa un poco el trazo
    x.lineWidth = e.pressure && e.pointerType === 'pen' ? 1.4 + e.pressure * 2.4 : 2.4;
    x.beginPath(); x.moveTo(...ultimo.current); x.lineTo(...p); x.stroke();
    ultimo.current = p;
    if (vacio) setVacio(false);
  };
  const soltar = () => {
    if (!dibujando.current) return;
    dibujando.current = false; ultimo.current = null;
    onChange(lienzo.current!.toDataURL('image/png'));
  };
  const borrar = () => {
    const c = lienzo.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setVacio(true); onChange(null);
  };

  return (
    <div className={className}>
      <div className={cx('relative overflow-hidden rounded-2xl bg-white ring-1 transition', vacio ? 'ring-line' : 'ring-brand/50')}>
        <canvas ref={lienzo} onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          className="block h-36 w-full cursor-crosshair touch-none" aria-label={etiqueta} />
        {vacio && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-medium text-subtle">
            <span className="flex items-center gap-1.5"><PenLine className="size-4" /> Firme aquí con el dedo o el mouse</span>
          </span>
        )}
        <span className="pointer-events-none absolute inset-x-6 bottom-7 border-b border-dashed border-line" />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-muted">
        <span>{etiqueta}</span>
        {!vacio && <button type="button" onClick={borrar} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Eraser className="size-3.5" /> Borrar y repetir</button>}
      </div>
    </div>
  );
}
