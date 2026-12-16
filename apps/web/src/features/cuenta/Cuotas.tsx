import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Aviso, Boton, CLASE_CAMPO, Insignia, Tarjeta } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { cx, diaLima, fechaCorta, mediodia, soles } from '../../lib/formato';
import type { Cuenta, EstadoCuota, Plan } from '../../lib/tipos';
import { useConfirmar } from '../../lib/confirmar';

const ESTADO: Record<EstadoCuota, { texto: string; tono: 'ok' | 'warn' | 'danger' | 'neutro' }> = {
  pagada: { texto: 'Pagada', tono: 'ok' }, parcial: { texto: 'Parcial', tono: 'warn' },
  pendiente: { texto: 'Pendiente', tono: 'neutro' }, vencida: { texto: 'Vencida', tono: 'danger' },
};
type Fila = { monto: string; vence: string; nota: string };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Suma días o meses a una fecha AAAA-MM-DD. */
function sumar(fecha: string, cada: 'semana' | 'quincena' | 'mes', veces: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  if (cada === 'mes') d.setUTCMonth(d.getUTCMonth() + veces);
  else d.setUTCDate(d.getUTCDate() + veces * (cada === 'semana' ? 7 : 15));
  return d.toISOString().slice(0, 10);
}

/** Reparte un total en cuotas iguales; la última absorbe los céntimos. */
function repartir(total: number, n: number, desde: string, cada: 'semana' | 'quincena' | 'mes', inicial: number): Fila[] {
  const filas: Fila[] = [];
  if (inicial > 0) filas.push({ monto: inicial.toFixed(2), vence: diaLima(), nota: 'Inicial' });
  const resto = r2(total - inicial);
  if (n > 0 && resto > 0) {
    const parte = Math.floor((resto / n) * 100) / 100;
    for (let i = 0; i < n; i++) {
      filas.push({ monto: (i === n - 1 ? r2(resto - parte * (n - 1)) : parte).toFixed(2), vence: sumar(desde, cada, i), nota: '' });
    }
  }
  return filas;
}

/**
 * Cronograma de pagos del tratamiento. Se arma con atajos (contado, mitad y mitad, en N cuotas)
 * y luego cada cuota se puede ajustar a mano: monto, fecha y nota.
 */
export function Cuotas({ pacienteId, cuenta, alGuardar }: { pacienteId: number; cuenta: Cuenta; alGuardar: (p: Plan) => void }) {
  const [editando, setEditando] = useState(false);
  const confirmar = useConfirmar();
  const base = cuenta.baseCuotas;
  const actuales: Fila[] = cuenta.cuotas.map((c) => ({ monto: c.monto.toFixed(2), vence: c.vence, nota: c.nota }));
  const [filas, setFilas] = useState<Fila[]>(actuales);
  const [n, setN] = useState('3');
  const [cada, setCada] = useState<'semana' | 'quincena' | 'mes'>('mes');
  const [inicial, setInicial] = useState('');
  const [desde, setDesde] = useState(diaLima(30));

  const guardar = useMutation({
    mutationFn: (lista: Fila[]) => api<Plan>(`/pacientes/${pacienteId}/cuotas`, {
      method: 'PUT', body: { cuotas: lista.map((f) => ({ monto: Number(f.monto), vence: f.vence, nota: f.nota || null })) },
    }),
    onSuccess: (p) => { alGuardar(p); setEditando(false); },
  });
  const suma = r2(filas.reduce((s, f) => s + (Number(f.monto) || 0), 0));
  const diferencia = r2(base - suma);
  const cambiar = (i: number, campo: keyof Fila, v: string) => setFilas(filas.map((f, j) => (j === i ? { ...f, [campo]: v } : f)));
  const abrir = () => { setFilas(actuales.length ? actuales : repartir(base, 3, diaLima(30), 'mes', 0)); setEditando(true); };

  return (
    <Tarjeta titulo="Cuotas" accion={
      !editando && base > 0 && <Boton chico variante="secundario" onClick={abrir}><CalendarClock className="size-3.5" /> {cuenta.cuotas.length ? 'Cambiar cuotas' : 'Armar cuotas'}</Boton>
    }>
      {!editando ? (
        !cuenta.cuotas.length ? (
          <p className="text-[13px] text-muted">Sin cronograma: el paciente paga cuando quiera y lo que quiera. Si prefieren cuotas, ármalas aquí.</p>
        ) : (
          <ul className="space-y-1.5">
            {cuenta.cuotas.map((c) => (
              <li key={c.id} className="flex items-center gap-2.5 text-[13px]">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-canvas text-[11px] font-bold">{c.numero}</span>
                <span className="flex-1">{fechaCorta(mediodia(c.vence))}{c.nota && <span className="text-xs text-muted"> · {c.nota}</span>}</span>
                <span className="font-bold">{soles(c.monto)}</span>
                <Insignia tono={ESTADO[c.estado].tono}>{c.estado === 'parcial' ? `Falta ${soles(c.falta)}` : ESTADO[c.estado].texto}</Insignia>
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Atajo onClick={() => setFilas([{ monto: base.toFixed(2), vence: diaLima(), nota: 'Contado' }])}>Todo al contado</Atajo>
            <Atajo onClick={() => setFilas([
              { monto: r2(base / 2).toFixed(2), vence: diaLima(), nota: 'Al empezar' },
              { monto: r2(base - r2(base / 2)).toFixed(2), vence: diaLima(60), nota: 'Al terminar' },
            ])}>Mitad ahora, mitad al final</Atajo>
            <Atajo onClick={() => setFilas([])}>Sin cuotas</Atajo>
          </div>

          <div className="rounded-xl bg-canvas p-3">
            <p className="mb-2 text-xs font-semibold text-muted">O repártelo así:</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label>Inicial (S/)<input value={inicial} onChange={(e) => setInicial(e.target.value)} type="number" min="0" placeholder="0" className={cx(CLASE_CAMPO, 'mt-1 py-1.5')} /></label>
              <label>N.º de cuotas<input value={n} onChange={(e) => setN(e.target.value)} type="number" min="1" max="36" className={cx(CLASE_CAMPO, 'mt-1 py-1.5')} /></label>
              <label>Cada<select value={cada} onChange={(e) => setCada(e.target.value as typeof cada)} className={cx(CLASE_CAMPO, 'mt-1 py-1.5')}>
                <option value="semana">Semana</option><option value="quincena">Quincena</option><option value="mes">Mes</option>
              </select></label>
              <label>Primera cuota<input value={desde} onChange={(e) => setDesde(e.target.value)} type="date" className={cx(CLASE_CAMPO, 'mt-1 py-1.5')} /></label>
            </div>
            <Boton chico variante="suave" className="mt-2 w-full"
              onClick={() => setFilas(repartir(base, Math.max(1, Math.min(36, Number(n) || 1)), desde, cada, Math.min(base, Number(inicial) || 0)))}>
              Generar cuotas
            </Boton>
          </div>

          <ul className="space-y-1.5">
            <AnimatePresence initial={false}>
              {filas.map((f, i) => (
                <motion.li key={i} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <span className="w-5 text-center text-[11px] font-bold text-muted">{i + 1}</span>
                  <input value={f.monto} onChange={(e) => cambiar(i, 'monto', e.target.value)} type="number" min="0" step="0.01" aria-label="Monto"
                    className={cx(CLASE_CAMPO, 'w-24 px-2 py-1.5 text-right font-bold')} />
                  <input value={f.vence} onChange={(e) => cambiar(i, 'vence', e.target.value)} type="date" aria-label="Vence" className={cx(CLASE_CAMPO, 'w-36 px-2 py-1.5')} />
                  <input value={f.nota} onChange={(e) => cambiar(i, 'nota', e.target.value)} placeholder="Nota" className={cx(CLASE_CAMPO, 'min-w-0 flex-1 px-2 py-1.5')} />
                  <button onClick={() => setFilas(filas.filter((_, j) => j !== i))} aria-label="Quitar cuota" className="p-1 text-subtle hover:text-danger"><Trash2 className="size-3.5" /></button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          <button onClick={() => setFilas([...filas, { monto: Math.max(0, diferencia).toFixed(2), vence: filas.length ? sumar(filas[filas.length - 1].vence, 'mes', 1) : diaLima(30), nota: '' }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><Plus className="size-3.5" /> Agregar cuota</button>

          <div className={cx('rounded-lg px-3 py-2 text-xs font-semibold', Math.abs(diferencia) < 0.01 || !filas.length ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
            {!filas.length ? 'Sin cuotas: pagos libres.'
              : Math.abs(diferencia) < 0.01 ? `Las cuotas suman ${soles(suma)}: cubren todo el tratamiento.`
              : diferencia > 0 ? `Las cuotas suman ${soles(suma)}: faltan ${soles(diferencia)} para cubrir ${soles(base)}.`
              : `Las cuotas suman ${soles(suma)}: ${soles(-diferencia)} más que el tratamiento (${soles(base)}).`}
          </div>
          {guardar.error && <Aviso>{(guardar.error as ApiError).errores?.map((x) => x.mensaje).join('. ') || guardar.error.message}</Aviso>}
          <div className="flex justify-end gap-2">
            <Boton chico variante="secundario" onClick={() => setEditando(false)}>Cancelar</Boton>
            <Boton chico cargando={guardar.isPending} onClick={async () => {
              const total = filas.reduce((s, f) => s + (Number(f.monto) || 0), 0);
              const ok = await confirmar({
                tono: 'aviso', titulo: cuenta.cuotas.length ? '¿Reemplazar las cuotas?' : '¿Guardar estas cuotas?', textoBoton: 'Sí, guardar',
                monto: `${filas.length} cuota${filas.length === 1 ? '' : 's'}`,
                detalle: [['Total', soles(total)], ['Primera', filas[0] ? `${soles(Number(filas[0].monto) || 0)} · ${fechaCorta(mediodia(filas[0].vence))}` : '—']],
                mensaje: cuenta.cuotas.length ? 'El cronograma anterior se reemplaza por este.' : undefined,
              });
              if (ok) guardar.mutate(filas);
            }}>Guardar cuotas</Boton>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}

function Atajo({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-muted ring-1 ring-line hover:text-ink">{children}</button>;
}
