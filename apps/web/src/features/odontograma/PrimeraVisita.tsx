import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Boton } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { consultas } from '../../lib/consultas';
import type { Instantanea } from './modelo';

/**
 * ¿Es la primera visita? Lo es mientras el paciente no tenga odontograma inicial,
 * o si el que tiene se guardó en la atención abierta (se puede rehacer en ella).
 * Así las pestañas Historia, Odontograma y Plan funcionan como los pasos 1, 2 y 3.
 */
export function usePrimeraVisita(pacienteId: number, atencionId: number | null) {
  const copias = useQuery(consultas.instantaneas(pacienteId));
  const plan = useQuery(consultas.plan(pacienteId));
  const inicial = copias.data?.find((c) => c.tipo === 'inicial') ?? null;
  const listo = copias.isSuccess && plan.isSuccess;
  const primera = listo && !!atencionId && (!inicial || inicial.atencionId === atencionId);
  return { listo, primera, inicial, conPlan: (plan.data?.tratamientos.length ?? 0) > 0 };
}

function Paso({ numero, titulo, children, accion }: { numero: number; titulo: string; children: ReactNode; accion: ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      className="flex flex-wrap items-center gap-4 rounded-3xl bg-ink px-5 py-4 text-white">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-base font-bold text-ink">{numero}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold">{titulo}</p>
        <div className="text-[13px] leading-relaxed text-white/70">{children}</div>
      </div>
      {accion}
    </motion.section>
  );
}

/** Paso 2: marcar cómo llegó el paciente y guardarlo como odontograma inicial. */
export function PasoInicial({ pacienteId, atencionId, yaGuardado, alListo }: { pacienteId: number; atencionId: number; yaGuardado: boolean; alListo: () => void }) {
  const cliente = useQueryClient();
  const piezas = useQuery(consultas.odontograma(pacienteId));
  const marcadas = (piezas.data ?? []).filter((p) => p.estado || Object.keys(p.caras ?? {}).length).length;
  const guardar = useMutation({
    mutationFn: () => api<Instantanea[]>(`/pacientes/${pacienteId}/odontograma/inicial`, { body: { atencionId } }),
    onSuccess: (r) => { cliente.setQueryData(consultas.instantaneas(pacienteId).queryKey, r); alListo(); },
  });
  return (
    <Paso numero={2} titulo={yaGuardado ? 'Odontograma inicial guardado' : 'Odontograma inicial: ¿cómo llegó?'}
      accion={
        <div className="flex flex-col items-end gap-1">
          <Boton className="!bg-white !text-ink" cargando={guardar.isPending} onClick={() => guardar.mutate()}>
            <Check className="size-4" /> {yaGuardado ? 'Volver a guardar' : 'Guardar como inicial'}
          </Boton>
          {(guardar.error as ApiError | null) && <span className="text-xs text-red-300">{guardar.error!.message}</span>}
        </div>
      }>
      {yaGuardado
        ? 'Si corriges algo durante esta primera atención, vuelve a guardarlo. Después queda fijo como punto de partida.'
        : <>Marca caries, piezas ausentes, restauraciones o coronas que ya tenía. {marcadas ? `${marcadas} pieza${marcadas > 1 ? 's' : ''} con hallazgos.` : 'Si la boca está sana, igual puedes guardarlo.'}</>}
    </Paso>
  );
}

/** Paso 3: armar el plan sugerido desde el odontograma y seguir a "Hoy". */
export function PasoPlan({ pacienteId, conPlan, irAHoy }: { pacienteId: number; conPlan: boolean; irAHoy: () => void }) {
  const cliente = useQueryClient();
  const generar = useMutation({
    mutationFn: () => api<{ agregados: number }>(`/pacientes/${pacienteId}/plan/desde-odontograma`, { method: 'POST' }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['plan', pacienteId] });
      cliente.invalidateQueries({ queryKey: ['atencion'] });
    },
  });
  const r = generar.data;
  return (
    <Paso numero={3} titulo={conPlan ? 'Plan de tratamiento listo' : 'Plan de tratamiento'}
      accion={conPlan || (r && !r.agregados)
        ? <Boton className="!bg-white !text-ink" onClick={irAHoy}>Ir a Hoy <ArrowRight className="size-4" /></Boton>
        : (
          <div className="flex items-center gap-2">
            <button onClick={irAHoy} className="px-2 text-[13px] font-semibold text-white/70 hover:text-white">Saltar a Hoy</button>
            <Boton className="!bg-white !text-ink" cargando={generar.isPending} onClick={() => generar.mutate()}><Sparkles className="size-4" /> Generar plan sugerido</Boton>
          </div>
        )}>
      {conPlan
        ? (r ? `Se agregaron ${r.agregados} tratamiento${r.agregados === 1 ? '' : 's'}. ` : '') + 'Ajusta precios o sesiones aquí, y en Hoy marca lo que haces en esta cita.'
        : r && !r.agregados ? 'No hay hallazgos que pidan tratamiento (caries, extracciones…). En Hoy puedes registrar lo que hagas, como una limpieza, o solo cerrar si fue evaluación.'
          : 'El sistema sugiere los tratamientos según lo que marcaste en el odontograma. Luego los puedes cambiar o repartir en sesiones.'}
      {generar.error && <span className="block text-red-300">{generar.error.message}</span>}
    </Paso>
  );
}
